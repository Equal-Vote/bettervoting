import ipaddress
import select
import socket
import socketserver
import sys


class Forwarder(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


class Forward(socketserver.BaseRequestHandler):
    def handle(self):
        try:
            with socket.create_connection(("127.0.0.1", 443), timeout=10) as upstream:
                upstream.settimeout(None)
                peers = {self.request: upstream, upstream: self.request}
                readable = list(peers)
                while readable:
                    ready, _, _ = select.select(readable, [], [])
                    for source in ready:
                        data = source.recv(65536)
                        if data:
                            peers[source].sendall(data)
                        else:
                            readable.remove(source)
                            peers[source].shutdown(socket.SHUT_WR)
        except OSError as error:
            print(f"Phone connection failed: {error}", file=sys.stderr, flush=True)


def main():
    for wheel in sys.argv[2:]:
        sys.path.insert(0, wheel)
    from zeroconf import ServiceInfo, Zeroconf

    address = ipaddress.IPv4Address(sys.argv[1])
    if address.is_loopback or address.is_unspecified or address.is_multicast:
        raise ValueError("Choose the computer's LAN IPv4 address, not loopback or multicast.")
    names = ("bettervoting.local", "auth.bettervoting.local", "prod.bettervoting.local", "mail.bettervoting.local")
    with Forwarder((str(address), 443), Forward) as server:
        with Zeroconf(interfaces=[str(address)]) as zeroconf:
            for index, name in enumerate(names):
                info = ServiceInfo(
                    "_https._tcp.local.",
                    f"BetterVoting {index}._https._tcp.local.",
                    addresses=[address.packed],
                    port=443,
                    server=f"{name}.",
                )
                zeroconf.register_service(info)
            print(f"Phone access enabled on {address}:443.", flush=True)
            print("Only use this on a trusted network: Keycloak and Mailpit are exposed.", flush=True)
            print("Open https://bettervoting.local/ on your phone. Press Ctrl+C to stop.", flush=True)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as error:
        print(f"Cannot enable phone access: {error}", file=sys.stderr)
        sys.exit(1)
