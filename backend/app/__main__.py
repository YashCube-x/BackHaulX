"""Dual-stack IPv4+IPv6 dev server entrypoint eliminating Windows localhost IPv6 timeout (#69)."""

import os
import socket

import uvicorn


def create_dualstack_socket(port: int, backlog: int = 2048) -> socket.socket:
    """Bind a dual-stack IPv6+IPv4 socket when supported so both ::1 and 127.0.0.1 connect fast."""
    if socket.has_ipv6:
        try:
            sock = socket.socket(socket.AF_INET6, socket.SOCK_STREAM)
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
            sock.bind(("::", port))
            sock.listen(backlog)
            sock.setblocking(False)
            return sock
        except OSError:
            pass
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.bind(("0.0.0.0", port))
    sock.listen(backlog)
    sock.setblocking(False)
    return sock


def main() -> None:
    """Run FastAPI via uvicorn bound to both IPv4 and IPv6 localhost addresses."""
    port = int(os.getenv("PORT", "8000"))
    log_level = os.getenv("LOG_LEVEL", "info")
    sock = create_dualstack_socket(port)
    config = uvicorn.Config("app.main:app", port=port, log_level=log_level)
    uvicorn.Server(config).run(sockets=[sock])


if __name__ == "__main__":
    main()
