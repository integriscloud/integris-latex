"""Static test of the Compose file of a role (deploy/common/harden.sh, also with --dry-run).

    python3 -I check-compose.py <app|data|compile> <deploy directory>

nftables is the only filter (docs/spec.md, "Réseau et pare-feu"): Docker adds no rule and
forwards nothing, so a container on a bridge would have no network, and a published port would
bypass the firewall. Every service must be on the host network or on none, publish no port, and
listen where its role allows it: Nginx alone on 80/443 of every address (Application); web, api
and collab on the loopback; PostgreSQL, Redis and MinIO on the private address of the data
server only. Plain Python, no YAML module: the kit's Compose files keep to a simple subset
(two-space indentation, anchors merged with `<<: *name`).
"""

import re
import sys
from pathlib import Path

ROLE, DEPLOY = sys.argv[1], Path(sys.argv[2])
COMPOSE = DEPLOY / ROLE / "compose.yml"
failures = []


def fail(message):
    failures.append(message)


def parse(path):
    """Services of a Compose file: {name: {"keys": {key: value}, "text": block}}."""
    anchors, services = {}, {}
    current, block, section = None, None, None
    for line in path.read_text().splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        top = re.match(r"^([\w.-]+):\s*(?:&([\w-]+))?\s*$", line)
        if top:
            section = top.group(1)
            current = None
            block = anchors.setdefault(top.group(2), {"keys": {}, "text": ""}) if top.group(2) else None
            continue
        if section == "services":
            service = re.match(r"^  ([\w-]+):\s*$", line)
            if service:
                current = services.setdefault(service.group(1), {"keys": {}, "text": "", "merge": []})
                block = current
                continue
        if block is None:
            continue
        indent = 4 if current is not None else 2
        key = re.match(r"^ {%d}([\w<-]+):\s*(.*)$" % indent, line)
        if key:
            if key.group(1) == "<<":
                block.setdefault("merge", []).append(key.group(2).lstrip("*").strip())
            else:
                block["keys"][key.group(1)] = key.group(2).strip()
        block["text"] += line + "\n"
    for service in services.values():
        for name in service.pop("merge", []):
            if name not in anchors:
                fail(f"ancre *{name} inconnue")
                continue
            for k, v in anchors[name]["keys"].items():
                service["keys"].setdefault(k, v)
            service["text"] = anchors[name]["text"] + service["text"]
    return services


services = parse(COMPOSE)
if not services:
    fail(f"aucun service trouvé dans {COMPOSE}")

for name, service in services.items():
    mode = service["keys"].get("network_mode", "").strip("'\"")
    if mode not in ("host", "none"):
        fail(f"{name} : network_mode « {mode or 'absent (réseau bridge)'} », attendu host ou none")
    if "ports" in service["keys"]:
        fail(f"{name} : ports publiés (ils passeraient outre nftables)")
    if name != "nginx" and re.search(r"0\.0\.0\.0|\[::\]|listen_addresses=\*", service["text"]):
        fail(f"{name} : écoute sur toutes les adresses")


def command_has(name, *sequence):
    """True when the service's command carries these words in this order, one after the other."""
    words = re.findall(r"'([^']*)'|\"([^\"]*)\"|- ([^\s'\"]+)", services.get(name, {}).get("text", ""))
    words = [a or b or c for a, b, c in words]
    return any(words[i : i + len(sequence)] == list(sequence) for i in range(len(words)))


if ROLE == "app":
    expected = "web, api et collab sur 127.0.0.1, Nginx seul sur 80/443"
    if not command_has("web", "--hostname", "127.0.0.1"):
        fail("web : --hostname 127.0.0.1 absent de next start")
    # api and collab bind 127.0.0.1 in their code (apps/api/src/main.ts, apps/collab/src/server.ts);
    # the listeners actually open are checked once started (check_listeners, ops/status.sh).
    for conf in sorted((DEPLOY / "app" / "nginx").glob("*.tmpl")):
        for listen in re.findall(r"^\s*listen\s+([^;]+);", conf.read_text(), re.M):
            port = listen.split()[0].rsplit(":", 1)[-1]
            if port not in ("80", "443"):
                fail(f"Nginx ({conf.name}) : listen {listen}, attendu 80 ou 443")
elif ROLE == "data":
    expected = "PostgreSQL, Redis et MinIO sur DATA_IP seulement"
    if not command_has("postgres", "-c", "listen_addresses=${DATA_IP:?}"):
        fail("postgres : listen_addresses doit valoir ${DATA_IP:?} seul")
    if not command_has("minio", "--address", "${DATA_IP:?}:9000"):
        fail("minio : --address doit valoir ${DATA_IP:?}:9000")
    if not command_has("minio", "--console-address", "${DATA_IP:?}:9001"):
        fail("minio : --console-address doit valoir ${DATA_IP:?}:9001")
    binds = re.findall(r"^bind\s+(.+)$", (DEPLOY / "data" / "redis" / "redis.conf.tmpl").read_text(), re.M)
    if binds != ["${DATA_IP}"]:
        fail(f"redis : bind {binds}, attendu « bind ${{DATA_IP}} » seul")
else:
    expected = "aucun service qui écoute ; bacs à sable sans réseau"
    if services.get("sandbox-proxy", {}).get("keys", {}).get("network_mode") != "none":
        fail("sandbox-proxy : network_mode none attendu")

if failures:
    for message in failures:
        print(f"ERREUR : TEST services ({ROLE}) : {message}", file=sys.stderr)
    sys.exit(1)
modes = ", ".join(f"{n} {s['keys']['network_mode']}" for n, s in services.items())
print(f"  TEST services : {modes} ; aucun port publié ; {expected} : OK")
