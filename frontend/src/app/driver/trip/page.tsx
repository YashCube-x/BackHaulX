import ActiveTripPage from "./PageClient";

// Rendered behind the client-side RoleGate, so it is not part of the instant-navigation shell.
export const instant = false;

export default function Page() {
  return <ActiveTripPage />;
}
