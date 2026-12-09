"""Google OR-Tools PDPTW bundler and marginal detour economics (Module 3)."""

from dataclasses import dataclass
from typing import Sequence

from ortools.constraint_solver import pywrapcp, routing_enums_pb2

from app.models.logistics import Consignment
from app.services.geo import HIGHWAY_AVG_KMH, ROAD_CIRCUITY_FACTOR, haversine_km
from app.services.pricing import compute_detour_cost_inr

SERVICE_TIME_MINUTES = 8
MAX_SOLVER_CANDIDATES = 12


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


def _road_distance_m(a_lat: float, a_lon: float, b_lat: float, b_lon: float) -> int:
    km = haversine_km(a_lat, a_lon, b_lat, b_lon) * ROAD_CIRCUITY_FACTOR
    return max(0, int(round(km * 1000.0)))


def _travel_minutes(dist_m: int) -> int:
    km = dist_m / 1000.0
    return int(round((km / HIGHWAY_AVG_KMH) * 60.0))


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
) -> PdptwResult:
    """Solve Pickup & Delivery Problem with Time Windows + Capacity via Google OR-Tools."""
    pool = list(candidates[:MAX_SOLVER_CANDIDATES])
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
        )

    # Nodes: 0=Origin, 1=Destination, 2+2i=Pickup_i, 2+2i+1=Dropoff_i
    coords: list[tuple[float, float]] = [(origin_lat, origin_lon), (dest_lat, dest_lon)]
    demands: list[int] = [0, 0]
    node_meta: list[dict[str, object]] = [
        {"type": "ORIGIN", "name": origin_name, "lat": origin_lat, "lon": origin_lon},
        {"type": "DESTINATION", "name": dest_name, "lat": dest_lat, "lon": dest_lon},
    ]

    for c in pool:
        coords.append((c.pickup_lat, c.pickup_lon))
        demands.append(c.weight_kg)
        node_meta.append(
            {
                "type": "PICKUP",
                "consignment_id": c.id,
                "name": c.pickup_name,
                "lat": c.pickup_lat,
                "lon": c.pickup_lon,
                "weight_kg": c.weight_kg,
            }
        )
        coords.append((c.dropoff_lat, c.dropoff_lon))
        demands.append(-c.weight_kg)
        node_meta.append(
            {
                "type": "DROPOFF",
                "consignment_id": c.id,
                "name": c.dropoff_name,
                "lat": c.dropoff_lat,
                "lon": c.dropoff_lon,
                "weight_kg": c.weight_kg,
            }
        )

    num_nodes = len(coords)
    dist_matrix = [
        [
            _road_distance_m(coords[i][0], coords[i][1], coords[j][0], coords[j][1])
            for j in range(num_nodes)
        ]
        for i in range(num_nodes)
    ]
    time_matrix = [
        [
            _travel_minutes(dist_matrix[i][j]) + (SERVICE_TIME_MINUTES if i >= 2 else 0)
            for j in range(num_nodes)
        ]
        for i in range(num_nodes)
    ]

    manager = pywrapcp.RoutingIndexManager(num_nodes, 1, [0], [1])
    routing = pywrapcp.RoutingModel(manager)

    def distance_cb(from_index: int, to_index: int) -> int:
        return dist_matrix[manager.IndexToNode(from_index)][manager.IndexToNode(to_index)]

    dist_cb_idx = routing.RegisterTransitCallback(distance_cb)
    routing.SetArcCostEvaluatorOfAllVehicles(dist_cb_idx)

    routing.AddDimension(dist_cb_idx, 0, 5_000_000, True, "Distance")

    def time_cb(from_index: int, to_index: int) -> int:
        return time_matrix[manager.IndexToNode(from_index)][manager.IndexToNode(to_index)]

    time_cb_idx = routing.RegisterTransitCallback(time_cb)
    direct_minutes = _travel_minutes(dist_matrix[0][1])
    # Ensure long highway corridors (e.g. Delhi-Nashik) retain enough slack for
    # pickup/dropoff service times and realistic detour when UI deadline < direct drive time.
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
        30,
        effective_deadline,
        True,
        "Time",
    )
    time_dim = routing.GetDimensionOrDie("Time")

    def demand_cb(from_index: int) -> int:
        return demands[manager.IndexToNode(from_index)]

    demand_cb_idx = routing.RegisterUnaryTransitCallback(demand_cb)
    routing.AddDimensionWithVehicleCapacity(
        demand_cb_idx,
        0,
        [vehicle_capacity_kg],
        True,
        "Capacity",
    )

    for i, c in enumerate(pool):
        p_node = 2 + 2 * i
        d_node = 2 + 2 * i + 1
        p_idx = manager.NodeToIndex(p_node)
        d_idx = manager.NodeToIndex(d_node)

        routing.AddPickupAndDelivery(p_idx, d_idx)
        routing.solver().Add(routing.VehicleVar(p_idx) == routing.VehicleVar(d_idx))
        routing.solver().Add(time_dim.CumulVar(p_idx) <= time_dim.CumulVar(d_idx))

        # Allow solver to drop individual consignments if capacity/deadline prevents them,
        # scaling drop penalty to offered_rate so higher-value compatible loads win.
        drop_penalty = max(50_000, int(round(c.offered_rate * 250)))
        routing.AddDisjunction([p_idx], drop_penalty)
        routing.AddDisjunction([d_idx], drop_penalty)
        # Enforce both or neither of pickup & dropoff via equality of ActiveVar.
        routing.solver().Add(routing.ActiveVar(p_idx) == routing.ActiveVar(d_idx))

    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = (
        routing_enums_pb2.FirstSolutionStrategy.PARALLEL_CHEAPEST_INSERTION
    )
    search_params.local_search_metaheuristic = (
        routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    )
    search_params.time_limit.FromMilliseconds(150)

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
            estimated_duration_min=max(1, _travel_minutes(dist_matrix[0][1])),
        )

    route_steps: list[dict[str, object]] = []
    selected_ids: list[int] = []
    total_dist_m = 0
    idx = routing.Start(0)
    while not routing.IsEnd(idx):
        node = manager.IndexToNode(idx)
        meta = dict(node_meta[node])
        meta["eta_offset_min"] = int(solution.Value(time_dim.CumulVar(idx)))
        route_steps.append(meta)
        if node >= 2 and node % 2 == 0:
            selected_ids.append(int(meta["consignment_id"]))
        next_idx = solution.Value(routing.NextVar(idx))
        total_dist_m += routing.GetArcCostForVehicle(idx, next_idx, 0)
        idx = next_idx

    end_node = manager.IndexToNode(idx)
    end_meta = dict(node_meta[end_node])
    end_eta = int(solution.Value(time_dim.CumulVar(idx)))
    end_meta["eta_offset_min"] = end_eta
    route_steps.append(end_meta)

    by_id = {c.id: c for c in pool}
    selected = [by_id[cid] for cid in selected_ids if cid in by_id]

    route_distance_km = round(max(baseline_km, total_dist_m / 1000.0), 2)
    detour_km = round(max(0.0, route_distance_km - baseline_km), 2)
    gross_billing = round(sum(c.offered_rate for c in selected), 2)
    detour_cost = (
        compute_detour_cost_inr(detour_km, len(selected) * 2) if selected else 0.0
    )
    net_profit = round(gross_billing - detour_cost, 2)
    advance_60_pct = round(gross_billing * 0.60, 2)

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
    )
