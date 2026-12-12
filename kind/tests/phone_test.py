import importlib.util
import socket
import sys
import threading
import types
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

spec = importlib.util.spec_from_file_location("phone", Path(__file__).parents[1] / "phone.py")
phone = importlib.util.module_from_spec(spec)
spec.loader.exec_module(phone)


class ForwardTests(unittest.TestCase):
    def test_forwards_both_directions_after_client_half_close(self):
        client, incoming = socket.socketpair()
        upstream, server = socket.socketpair()
        client.settimeout(3)
        server.settimeout(3)
        with client, incoming, server:
            with patch.object(phone.socket, "create_connection", return_value=upstream):
                thread = threading.Thread(target=phone.Forward, args=(incoming, None, None))
                thread.start()
                try:
                    client.sendall(b"request")
                    client.shutdown(socket.SHUT_WR)
                    self.assertEqual(server.recv(7), b"request")
                    self.assertEqual(server.recv(1), b"")
                    server.sendall(b"response")
                    server.shutdown(socket.SHUT_WR)
                    self.assertEqual(client.recv(8), b"response")
                    self.assertEqual(client.recv(1), b"")
                finally:
                    client.close()
                    server.close()
                    thread.join(timeout=3)
                self.assertFalse(thread.is_alive())

    def test_advertises_mail_hostname(self):
        zeroconf = types.ModuleType("zeroconf")
        zeroconf.ServiceInfo = MagicMock()
        zeroconf.Zeroconf = MagicMock()
        with patch.dict(sys.modules, {"zeroconf": zeroconf}), \
                patch.object(sys, "argv", ["phone.py", "192.0.2.1"]), \
                patch.object(phone, "Forwarder"):
            phone.main()
        servers = [call.kwargs["server"] for call in zeroconf.ServiceInfo.call_args_list]
        self.assertIn("mail.bettervoting.local.", servers)


if __name__ == "__main__":
    unittest.main()
