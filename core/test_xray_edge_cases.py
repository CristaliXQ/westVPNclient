import link_to_xray

links = [
    ("VLESS Reality", "vless://d72f05b0-b182-4783-a6f2-21cecc7d841a@31.76.101.39:443?security=reality&encryption=none&pbk=SibLV5WBGdljTiUCmKx77KhHQfErCwjDMD_ZLoha3js&fp=chrome&type=tcp&flow=xtls-rprx-vision&sni=dzen.ru&sid=a1b2c3d4#Test1"),
    ("VLESS WS", "vless://d72f05b0-b182-4783-a6f2-21cecc7d841a@example.com:443?type=ws&security=tls&sni=example.com&path=/ws&host=example.com#Test2"),
    ("Trojan WS", "trojan://password123@example.com:443?type=ws&security=tls&sni=example.com&path=/trojan&allowInsecure=1#Test3"),
    ("VMess WS", "vmess://eyJhZGQiOiJleGFtcGxlLmNvbSIsImFpZCI6MCwiaG9zdCI6ImV4YW1wbGUuY29tIiwiaWQiOiIxMjM0NTY3OC0xMjM0LTEyMzQtMTIzNC0xMjM0NTY3ODkxYmMiLCJuZXQiOiJ3cyIsInBhdGgiOiIvd3MiLCJwb3J0Ijo0NDMsInBzIjoiVGVzdCBWTWVzcyIsInNjeSI6ImF1dG8iLCJzbmkiOiJleGFtcGxlLmNvbSIsInRscyI6InRscyJ9"),
    ("Shadowsocks Plain", "ss://YWVzLTEyOC1nY206cGFzc3dvcmQ=@1.2.3.4:8388#TestSS"),
    ("Shadowsocks URL Auth", "ss://chacha20-ietf-poly1305:secret123@1.2.3.4:8388#TestSS2"),
    ("Hysteria2 Salamander", "hy2://secretpass@1.2.3.4:443?sni=example.com&obfs=salamander&obfs-password=salpw&mport=20000-30000&insecure=1#TestHy2"),
    ("VLESS xhttp", "vless://uuid@1.2.3.4:443?type=xhttp&security=reality&sni=example.com&path=/xhttp&mode=auto#TestXhttp"),
    ("VLESS gRPC gun", "vless://uuid@1.2.3.4:443?type=grpc&security=tls&sni=example.com&serviceName=svc&mode=gun#TestGrpc"),
    ("VLESS httpupgrade", "vless://uuid@1.2.3.4:443?type=httpupgrade&security=tls&sni=example.com&path=/hu#TestHU"),
    ("Shadowsocks plugin", "ss://YWVzLTEyOC1nY206cGFzc3dvcmQ=@1.2.3.4:8388/?plugin=v2ray-plugin%3Bpath%3D%2Fws#SSPlugin")
]

failed = 0
for name, link in links:
    out = link_to_xray.parse_link_to_outbound(link)
    if out is None:
        print(f"[FAIL] {name}: parsed to None")
        failed += 1
    else:
        print(f"[OK] {name}: protocol={out.get('protocol')}, tag={out.get('tag')}")

assert link_to_xray.parse_link_to_outbound("vless://uuid@:443?type=tcp#EmptyHost") is None
hy = link_to_xray.parse_link_to_outbound(links[6][1])
assert hy["streamSettings"]["tlsSettings"]["allowInsecure"] is True
assert hy["streamSettings"]["finalmask"]["udp"][0]["type"] == "salamander"
assert hy["streamSettings"]["finalmask"]["quicParams"]["udpHop"]["ports"] == "20000-30000"
grpc = link_to_xray.parse_link_to_outbound(links[8][1])
assert grpc["streamSettings"]["grpcSettings"]["multiMode"] is False
print(f"ALL XRAY EDGE TESTS PASSED ({len(links)} protocols)")
raise SystemExit(1 if failed else 0)
