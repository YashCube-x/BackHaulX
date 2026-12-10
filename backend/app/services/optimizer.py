"""Google OR-Tools PDPTW bundler and marginal detour economics (Module 3)."""

from dataclasses import dataclass, field
from datetime import datetime
from typing import Sequence

from ortools.constraint_solver import pywrapcp, routing_enums_pb2

from app.db.base import CargoCategory
from app.models.logistics import Consignment
from app.services.geo import (
    HIGHWAY_AVG_KMH,
    ROAD_CIRCUITY_FACTOR,
    compute_curfew_intervals_minutes,
    find_no_entry_zone,
    haversine_km,
)
from app.services.pricing import (
    FUEL_COST_PER_KM_INR,
    LOADING_HANDLING_INR_PER_STOP,
    TOLL_SURCHARGE_PER_DETOUR_KM_INR,
    compute_detour_cost_inr,
)

SERVICE_TIME_MINUTES = 8
MAX_SOLVER_CANDIDATES = 12
DEFAULT_VEHICLE_CAPACITY_CBM = 36.0

INCOMPATIBLE_CARGO_PAIRS: frozenset[frozenset[CargoCategory]] = frozenset(
    {
        frozenset({CargoCategory.HAZARDOUS, CargoCategory.FOOD}),
        frozenset({CargoCategory.HAZARDOUS, CargoCategory.PERISHABLE}),
        frozenset({CargoCategory.HAZARDOUS, CargoCategory.FRAGILE}),
        frozenset({CargoCategory.HEAVY_INDUSTRIAL, CargoCategory.FOOD}),
    }
)


def are_cargo_categories_compatible(a: CargoCategory, b: CargoCategory) -> bool:
    """Return True if two cargo categories can safely share the same truck."""
    if a == b:
        return True
    return frozenset({a, b}) not in INCOMPATIBLE_CARGO_PAIRS


@dataclass(frozen=True)
class PdptwResult:
    """Optimized bundle, stop sequence, and marginal driver economics."""

    selected_consignments: list[Consignment]
    route_steps: list[dict[str, object]]
    route_distance_km: float
    detour_km: float
    gross_billing: float
    detour_cost: float
    net_profit: float
    advance_60_pct: float
    estimated_duration_min: int
    total_volume_cbm: float = 0.0
    curfew_flagged_ids: list[int] = field(default_factory=list)


def _road_distance_m(a_lat: float, a_lon: float, b_lat: float, b_lon: float) -> int:
    km = haversine_km(a_lat, a_lon, b_lat, b_lon) * ROAD_CIRCUITY_FACTOR
    return max(0, int(round(km * 1000.0)))


def _travel_minutes(dist_m: int) -> int:
    km = dist_m / 1000.0
    return int(round((km / HIGHWAY_AVG_KMH) * 60.0))


def build_solver_coords(
    *,
    origin_lat: float,
    origin_lon: float,
    dest_lat: float,
    dest_lon: float,
    candidates: Sequence[Consignment],
) -> list[tuple[float, float]]:
    """Return ordered node coordinate list matching solve_pdptw_bundle indexing."""
    coords: list[tuple[float, float]] = [
        (origin_lat, origin_lon),
        (dest_lat, dest_lon),
        (origin_lat, origin_lon),
    ]
    for c in candidates:
        coords.append((c.pickup_lat, c.pickup_lon))
        coords.append((c.dropoff_lat, c.dropoff_lon))
    return coords


def solve_pdptw_bundle(
    *,
    origin_name: str,
    origin_lat: float,
    origin_lon: float,
    dest_name: str,
    dest_lat: float,
    dest_lon: float,
    vehicle_capacity_kg: int,
    deadline_minutes: int,
    baseline_distance_km: float,
    candidates: Sequence[Consignment],
    vehicle_capacity_cbm: float = DEFAULT_VEHICLE_CAPACITY_CBM,
    allowed_cargo_categories: Sequence[CargoCategory] | None = None,
    osrm_distance_matrix_m: list[list[int]] | None = None,
    osrm_duration_matrix_min: list[list[int]] | None = None,
    departure_time: datetime | None = None,
    enforce_curfew_windows: bool = True,
) -> PdptwResult:
    """Solve PDPTW with weight + 3D volume, cargo compatibility, OSRM matrix & curfews."""
    allowed_set = set(allowed_cargo_categories) if allowed_cargo_categories else None
    pool: list[Consignment] = []
    for c in candidates:
        if len(pool) >= MAX_SOLVER_CANDIDATES:
            break
        vol = float(getattr(c, "volume_cbm", 1.0) or 1.0)
        cat = getattr(c, "cargo_category", CargoCategory.GENERAL) or CargoCategory.GENERAL
        if c.weight_kg > vehicle_capacity_kg or vol > vehicle_capacity_cbm:
            continue
        if allowed_set is not None and cat not in allowed_set:
            continue
        pool.append(c)

    baseline_km = max(1.0, baseline_distance_km)

    if not pool:
        base_min = max(1, int(round((baseline_km / HIGHWAY_AVG_KMH) * 60.0)))
        return PdptwResult(
            selected_consignments=[],
            route_steps=[
                {"type": "ORIGIN", "name": origin_name, "lat": origin_lat, "lon": origin_lon},
                {"type": "DESTINATION", "name": dest_name, "lat": dest_lat, "lon": dest_lon},
            ],
            route_distance_km=round(baseline_km, 2),
            detour_km=0.0,
            gross_billing=0.0,
            detour_cost=0.0,
            net_profit=0.0,
            advance_60_pct=0.0,
            estimated_duration_min=base_min,
            total_volume_cbm=0.0,
        )

    # Nodes: 0=Origin, 1=Destination, 2=Mandatory Anchor at Origin (forces baseline cost B even when empty),
    #        3+2i=Pickup_i, 3+2i+1=Dropoff_i
    coords = build_solver_coords(
        origin_lat=origin_lat,
        origin_lon=origin_lon,
        dest_lat=dest_lat,
        dest_lon=dest_lon,
        candidates=pool,
    )
    demands_kg: list[int] = [0, 0, 0]
    demands_liters: list[int] = [0, 0, 0]
    node_meta: list[dict[str, object]] = [
        {"type": "ORIGIN", "name": origin_name, "lat": origin_lat, "lon": origin_lon},
        {"type": "DESTINATION", "name": dest_name, "lat": dest_lat, "lon": dest_lon},
        {"type": "ANCHOR", "name": origin_name, "lat": origin_lat, "lon": origin_lon},
    ]

    for c in pool:
        vol_cbm = round(float(getattr(c, "volume_cbm", 1.0) or 1.0), 3)
        vol_liters = max(1, int(round(vol_cbm * 1000.0)))
        cat = getattr(c, "cargo_category", CargoCategory.GENERAL) or CargoCategory.GENERAL
        p_zone = find_no_entry_zone(c.pickup_lat, c.pickup_lon)
        d_zone = find_no_entry_zone(c.dropoff_lat, c.dropoff_lon)
        demands_kg.extend([c.weight_kg, -c.weight_kg])
        demands_liters.extend([vol_liters, -vol_liters])
        node_meta.append(
            {
                "type": "PICKUP",
                "consignment_id": c.id,
                "name": c.pickup_name,
                "lat": c.pickup_lat,
                "lon": c.pickup_lon,
                "weight_kg": c.weight_kg,
                "volume_cbm": vol_cbm,
                "cargo_category": cat.value,
                **({"no_entry_zone": p_zone.city} if p_zone is not None else {}),
            }
        )
        node_meta.append(
            {
                "type": "DROPOFF",
                "consignment_id": c.id,
                "name": c.dropoff_name,
                "lat": c.dropoff_lat,
                "lon": c.dropoff_lon,
                "weight_kg": c.weight_kg,
                "volume_cbm": vol_cbm,
                "cargo_category": cat.value,
                **({"no_entry_zone": d_zone.city} if d_zone is not None else {}),
            }
        )

    num_nodes = len(coords)
    use_osrm_table = (
        osrm_distance_matrix_m is not None
        and osrm_duration_matrix_min is not None
        and len(osrm_distance_matrix_m) == num_nodes
        and len(osrm_duration_matrix_min) == num_nodes
        and all(len(r) == num_nodes for r in osrm_distance_matrix_m)
        and all(len(r) == num_nodes for r in osrm_duration_matrix_min)
    )

    if use_osrm_table:
        assert osrm_distance_matrix_m is not None and osrm_duration_matrix_min is not None
        dist_matrix = [
            [
                0 if (i == 0 and j == 2) else max(0, int(osrm_distance_matrix_m[i][j]))
                for j in range(num_nodes)
            ]
            for i in range(num_nodes)
        ]
        time_matrix = [
            [
                max(0, int(osrm_duration_matrix_min[i][j]))
                + (SERVICE_TIME_MINUTES if i >= 3 else 0)
                for j in range(num_nodes)
            ]
            for i in range(num_nodes)
        ]
    else:
        dist_matrix = [
            [
                0
                if (i == 0 and j == 2)
                else _road_distance_m(coords[i][0], coords[i][1], coords[j][0], coords[j][1])
                for j in range(num_nodes)
            ]
            for i in range(num_nodes)
        ]
        time_matrix = [
            [
                _travel_minutes(dist_matrix[i][j]) + (SERVICE_TIME_MINUTES if i >= 3 else 0)
                for j in range(num_nodes)
            ]
            for i in range(num_nodes)
        ]

    manager = pywrapcp.RoutingIndexManager(num_nodes, 1, [0], [1])
    routing = pywrapcp.RoutingModel(manager)
    anchor_idx = manager.NodeToIndex(2)
    routing.solver().Add(routing.NextVar(routing.Start(0)) == anchor_idx)

    def distance_cb(from_index: int, to_index: int) -> int:
        return dist_matrix[manager.IndexToNode(from_index)][manager.IndexToNode(to_index)]

    per_km_paise = (FUEL_COST_PER_KM_INR + TOLL_SURCHARGE_PER_DETOUR_KM_INR) * 100.0

    def cost_paise_cb(from_index: int, to_index: int) -> int:
        meters = dist_matrix[manager.IndexToNode(from_index)][manager.IndexToNode(to_index)]
        return int(round((meters / 1000.0) * per_km_paise))

    dist_cb_idx = routing.RegisterTransitCallback(distance_cb)
    cost_cb_idx = routing.RegisterTransitCallback(cost_paise_cb)
    routing.SetArcCostEvaluatorOfAllVehicles(cost_cb_idx)

    routing.AddDimension(dist_cb_idx, 0, 5_000_000, True, "Distance")

    def time_cb(from_index: int, to_index: int) -> int:
        return time_matrix[manager.IndexToNode(from_index)][manager.IndexToNode(to_index)]

    time_cb_idx = routing.RegisterTransitCallback(time_cb)
    direct_minutes = max(
        _travel_minutes(dist_matrix[0][1]),
        time_matrix[0][1],
    )
    min_feasible_with_detour = direct_minutes + max(
        120,
        len(pool) * (SERVICE_TIME_MINUTES * 2 + 20),
    )
    effective_deadline = max(
        deadline_minutes,
        min_feasible_with_detour,
    )
    routing.AddDimension(
        time_cb_idx,
        120,
        effective_deadline,
        True,
        "Time",
    )
    time_dim = routing.GetDimensionOrDie("Time")

    def demand_kg_cb(from_index: int) -> int:
        return demands_kg[manager.IndexToNode(from_index)]

    demand_kg_cb_idx = routing.RegisterUnaryTransitCallback(demand_kg_cb)
    routing.AddDimensionWithVehicleCapacity(
        demand_kg_cb_idx,
        0,
        [vehicle_capacity_kg],
        True,
        "Capacity",
    )

    # Second capacity dimension: 3D cargo volume in integer dm^3 (liters).
    def demand_vol_cb(from_index: int) -> int:
        return demands_liters[manager.IndexToNode(from_index)]

    capacity_liters = max(1, int(round(vehicle_capacity_cbm * 1000.0)))
    demand_vol_cb_idx = routing.RegisterUnaryTransitCallback(demand_vol_cb)
    routing.AddDimensionWithVehicleCapacity(
        demand_vol_cb_idx,
        0,
        [capacity_liters],
        True,
        "Volume",
    )

    curfew_flagged: set[int] = set()
    for i, c in enumerate(pool):
        p_node = 3 + 2 * i
        d_node = 3 + 2 * i + 1
        p_idx = manager.NodeToIndex(p_node)
        d_idx = manager.NodeToIndex(d_node)

        routing.AddPickupAndDelivery(p_idx, d_idx)
        routing.solver().Add(routing.VehicleVar(p_idx) == routing.VehicleVar(d_idx))
        routing.solver().Add(time_dim.CumulVar(p_idx) <= time_dim.CumulVar(d_idx))

        net_before_detour_inr = max(0.0, c.offered_rate - 2.0 * LOADING_HANDLING_INR_PER_STOP)
        drop_penalty_paise = int(round(net_before_detour_inr * 100.0))
        half_p = drop_penalty_paise // 2
        other_p = drop_penalty_paise - half_p
        routing.AddDisjunction([p_idx], half_p)
        routing.AddDisjunction([d_idx], other_p)
        routing.solver().Add(routing.ActiveVar(p_idx) == routing.ActiveVar(d_idx))

        if departure_time is not None and enforce_curfew_windows:
            for node_idx, lat, lon in ((p_idx, c.pickup_lat, c.pickup_lon), (d_idx, c.dropoff_lat, c.dropoff_lon)):
                zone = find_no_entry_zone(lat, lon)
                if zone is None:
                    continue
                curfew_flagged.add(c.id)
                for c_start, c_end in compute_curfew_intervals_minutes(
                    zone, departure_time, effective_deadline
                ):
                    if c_end > c_start:
                        time_dim.CumulVar(node_idx).RemoveInterval(c_start, c_end)

    # Cargo category incompatibility constraints (e.g., HAZARDOUS vs FOOD/PERISHABLE).
    for i in range(len(pool)):
        cat_i = getattr(pool[i], "cargo_category", CargoCategory.GENERAL) or CargoCategory.GENERAL
        p_i = manager.NodeToIndex(3 + 2 * i)
        for j in range(i + 1, len(pool)):
            cat_j = getattr(pool[j], "cargo_category", CargoCategory.GENERAL) or CargoCategory.GENERAL
            if not are_cargo_categories_compatible(cat_i, cat_j):
                p_j = manager.NodeToIndex(3 + 2 * j)
                routing.solver().Add(routing.ActiveVar(p_i) + routing.ActiveVar(p_j) <= 1)

    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = (
        routing_enums_pb2.FirstSolutionStrategy.PARALLEL_CHEAPEST_INSERTION
    )
    search_params.local_search_metaheuristic = (
        routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    )
    # Keep solver search capped so total Python+C++ solve stays well below 200ms.
    search_params.time_limit.FromMilliseconds(80)
    search_params.lns_time_limit.FromMilliseconds(30)

    solution = routing.SolveWithParameters(search_params)

    if solution is None:
        return PdptwResult(
            selected_consignments=[],
            route_steps=[node_meta[0], node_meta[1]],
            route_distance_km=round(baseline_km, 2),
            detour_km=0.0,
            gross_billing=0.0,
            detour_cost=0.0,
            net_profit=0.0,
            advance_60_pct=0.0,
            estimated_duration_min=max(1, direct_minutes),
            total_volume_cbm=0.0,
            curfew_flagged_ids=sorted(curfew_flagged),
        )

    route_steps: list[dict[str, object]] = []
    selected_ids: list[int] = []
    total_dist_m = 0
    idx = routing.Start(0)
    while not routing.IsEnd(idx):
        node = manager.IndexToNode(idx)
        if node != 2:
            meta = dict(node_meta[node])
            meta["eta_offset_min"] = int(solution.Value(time_dim.CumulVar(idx)))
            if "no_entry_zone" in meta:
                meta["hub_handoff_recommended"] = True
            route_steps.append(meta)
            if node >= 3 and (node - 3) % 2 == 0:
                selected_ids.append(int(meta["consignment_id"]))
        next_idx = solution.Value(routing.NextVar(idx))
        total_dist_m += dist_matrix[node][manager.IndexToNode(next_idx)]
        idx = next_idx

    end_node = manager.IndexToNode(idx)
    end_meta = dict(node_meta[end_node])
    end_eta = int(solution.Value(time_dim.CumulVar(idx)))
    end_meta["eta_offset_min"] = end_eta
    route_steps.append(end_meta)

    by_id = {c.id: c for c in pool}
    selected = [by_id[cid] for cid in selected_ids if cid in by_id]

    direct_haversine_km = dist_matrix[0][1] / 1000.0
    detour_km = (
        round(max(0.0, (total_dist_m / 1000.0) - direct_haversine_km), 2)
        if selected
        else 0.0
    )
    route_distance_km = round(baseline_km + detour_km, 2)
    gross_billing = round(sum(c.offered_rate for c in selected), 2)
    detour_cost = (
        compute_detour_cost_inr(detour_km, len(selected) * 2) if selected else 0.0
    )
    net_profit = round(gross_billing - detour_cost, 2)
    advance_60_pct = round(gross_billing * 0.60, 2)
    total_volume_cbm = round(sum(float(getattr(c, "volume_cbm", 1.0) or 1.0) for c in selected), 3)

    return PdptwResult(
        selected_consignments=selected,
        route_steps=route_steps,
        route_distance_km=route_distance_km,
        detour_km=detour_km,
        gross_billing=gross_billing,
        detour_cost=detour_cost,
        net_profit=net_profit,
        advance_60_pct=advance_60_pct,
        estimated_duration_min=max(1, end_eta),
        total_volume_cbm=total_volume_cbm,
        curfew_flagged_ids=sorted(curfew_flagged),
    )
