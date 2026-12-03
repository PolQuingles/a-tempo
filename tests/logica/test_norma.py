"""La norma d'assistència és escrita dues vegades: a l'app (js/02-dades.js › ruleStatus) i als avisos al mòbil
(.github/scripts/norma.py). Aquesta prova genera molts casos a l'atzar (baixes, produccions que algú no fa, sessions
compartides (amb ordre o sense), concerts, cordes no convocades, llistes buides, diferents mínims, durades i minuts de retard…) i comprova que totes dues diuen
exactament el mateix per a cada persona i producció.

    python3 tests/logica/test_norma.py            # amb Node (com a les proves automàtiques)
    NORMA_JS="<ordre>" python3 tests/logica/test_norma.py   # amb un altre intèrpret de JavaScript
"""
import datetime, json, os, random, shlex, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, ".github", "scripts"))
import dades, norma

SECS = ["S", "C", "T", "B"]
TYPES = ["Assaig", "Assaig", "Assaig", "Assaig general", "Concert", "Altres"]
MARKS = ["P", "P", "P", "R", "FJ", "FNJ", "FNJ", "NP"]


def cases(n, seed):
    rnd = random.Random(seed)
    today = datetime.date.today()
    day = lambda k: (today + datetime.timedelta(days=k)).isoformat()
    out = []
    for _ in range(n):
        members = []
        for i in range(rnd.randint(1, 7)):
            m = {"id": f"m{i}", "name": f"M{i}", "section": rnd.choice(SECS), "active": True}
            if rnd.random() < .3:
                a = rnd.randint(-25, 15)
                m["leaves"] = [{"from": day(a), "to": day(a + rnd.randint(0, 12)) if rnd.random() < .8 else ""}]
            members.append(m)
        prods = []
        for j in range(rnd.randint(1, 3)):
            sessions = []
            for k in range(rnd.randint(1, 9)):
                s = {"id": f"p{j}s{k}", "date": day(rnd.randint(-25, 20)), "type": rnd.choice(TYPES)}
                if rnd.random() < .8:   # l'hora: de vegades sense final, o amb un final absurd
                    h = rnd.randint(9, 20)
                    s["time"] = f"{h:02d}:{rnd.choice([0, 15, 30, 45]):02d}"
                    if rnd.random() < .8:
                        s["end"] = f"{min(23, h + rnd.randint(-1, 4)):02d}:{rnd.choice([0, 30]):02d}"
                if rnd.random() < .15:   # temps d'assaig posat a mà (un cap de setmana): mana sobre les hores
                    s["mins"] = rnd.choice([335, 175, 90, 0])
                if rnd.random() < .25:
                    s["sections"] = rnd.sample(SECS, rnd.randint(1, 3))
                if rnd.random() < .2:
                    s["alsoIn"] = [f"p{rnd.randrange(4)}"]   # de vegades, una producció que no existeix
                    if rnd.random() < .6:   # l'ordre triat, amb l'hora del canvi (bona, fora de lloc o sense), i de vegades unes parts que no lliguen
                        ps = [f"p{j}"] + s["alsoIn"] + ([f"p{rnd.randrange(4)}"] if rnd.random() < .3 else [])
                        rnd.shuffle(ps)
                        s["parts"] = [{"p": p} for p in ps]
                        for x in s["parts"][:-1]:
                            if rnd.random() < .7:
                                x["to"] = f"{rnd.randint(8, 23):02d}:{rnd.choice([0, 15, 30, 45]):02d}"
                sessions.append(s)
            prods.append({"id": f"p{j}", "name": f"P{j}", "sessions": sessions,
                          "excluded": [m["id"] for m in members if rnd.random() < .15]})
        if rnd.random() < .3:   # un reforç: només fa una o dues produccions (a les altres, com si no hi fos)
            g = rnd.choice(members)["id"]
            for p in rnd.sample(prods, rnd.randint(1, len(prods))):
                p["guests"] = [g]
        attendance = {}
        for p in prods:
            for s in p["sessions"]:
                if s["date"] > today.isoformat():
                    # Absències ja avisades d'assajos que han de venir (i, de vegades, alguna marca que no ho és).
                    for sec in SECS:
                        ms = {m["id"]: {"s": rnd.choice(["FJ", "FJ", "FNJ", "P", "NP"])} for m in members if m["section"] == sec and rnd.random() < .3}
                        if ms:
                            attendance[f"{s['id']}_{sec}"] = {"sessionId": s["id"], "section": sec, "marks": ms}
                    continue
                if rnd.random() < .2:
                    continue
                for sec in SECS:
                    ms = {m["id"]: {"s": rnd.choice(MARKS)} for m in members if m["section"] == sec and rnd.random() < .85}
                    for mk in ms.values():   # retards amb minuts, sense, o més llargs que la sessió
                        if mk["s"] == "R" and rnd.random() < .8:
                            mk["min"] = rnd.choice([5, 10, 15, 30, 45, 90, 400])
                        if mk["s"] in ("P", "R") and rnd.random() < .2:
                            mk["early"] = rnd.choice([10, 30, 60, 300])
                    if ms or rnd.random() < .1:   # també alguna llista buida
                        attendance[f"{s['id']}_{sec}"] = {"sessionId": s["id"], "section": sec, "marks": ms}
        config = {}
        choices = {}
        if rnd.random() < .4:   # cadascú tria les produccions: qui diu que no, no la fa
            config["prodChoice"] = True
            for m in members:
                if rnd.random() < .7:
                    choices[m["id"]] = {"memberId": m["id"], "prods": {p["id"]: rnd.choice(["yes", "no", "yes"]) for p in prods if rnd.random() < .8}}
        elif rnd.random() < .3:   # tries desades d'abans, però l'opció desactivada: no compten
            choices = {m["id"]: {"memberId": m["id"], "prods": {p["id"]: "no" for p in prods}} for m in members}
        mn = rnd.choice([80, 80, 75, 60, 90, 100, 1, 66.5, None])
        if mn is not None:
            config["minAttendance"] = mn
        au = rnd.choice([60, 60, 50, 70, None, None, 0, 95, "65", 80])   # de vegades per sobre de la norma: no compta
        if au is not None:
            config["minAudition"] = au
        out.append({"config": config, "members": members, "productions": prods, "attendance": attendance, "choices": choices,
                    "checks": [[p["id"], m["id"]] for p in prods for m in members]})
    return out


def python_side(c):
    productions = {p["id"]: p for p in c["productions"]}
    if c["config"].get("prodChoice"):
        productions = norma.apply_choices(productions, c["choices"])
    productions = norma.apply_guests(productions)
    sessions = norma.sessions_of(productions)
    k = dades.KINDS[dades.kind(c["config"])]
    skip = set(k["shows"]) | {"Altres", "Reunió"}
    members = {m["id"]: m for m in c["members"]}
    today = datetime.date.today().isoformat()
    res = []
    for pid, mid in c["checks"]:
        r = norma.rule_status(productions, sessions, c["attendance"], pid, mid, members[mid], today, norma.minimum(c["config"]), skip, norma.audition(c["config"]))
        res.append(r and {"status": r["status"], "att": r["att"], "abs": r["ab"], "remaining": r["remaining"], "cur": r["cur"], "best": r["best"]})
    return res


def main():
    all_cases = cases(400, 20260924)
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
        json.dump(all_cases, f)
        path = f.name
    cmd = shlex.split(os.environ.get("NORMA_JS") or "node tests/logica/run.js --norma") + [path]
    p = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    os.unlink(path)
    if p.returncode:
        sys.exit(f"L'app no ha pogut calcular la norma:\n{p.stdout}\n{p.stderr}")
    js = json.loads(p.stdout.strip().splitlines()[-1])
    checked = diff = states = 0
    seen = set()
    for i, c in enumerate(all_cases):
        py = python_side(c)
        for (pid, mid), a, b in zip(c["checks"], js[i], py):
            checked += 1
            seen.add((a or {}).get("status"))
            same = (a is None) == (b is None) and (a is None or (
                a["status"] == b["status"] and a["att"] == b["att"] and a["abs"] == b["abs"] and a["remaining"] == b["remaining"]
                and abs(a["cur"] - b["cur"]) < 1e-12 and abs(a["best"] - b["best"]) < 1e-12))
            if not same:
                diff += 1
                if diff <= 5:
                    print(f"Cas {i}, producció {pid}, persona {mid}:\n  app:    {a}\n  avisos: {b}")
    states = sorted(x or "cap" for x in seen)
    print(f"{checked} comprovacions en {len(all_cases)} casos ({', '.join(states)}): {diff} diferències")
    sys.exit(1 if diff or len(seen) < 5 else 0)


if __name__ == "__main__":
    main()
