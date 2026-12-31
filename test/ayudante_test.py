"""python test/ayudante_test.py: prueba en una carpeta temporal lo que corre en la VM."""
import base64
import hashlib
import io
import json
import gzip
import shutil
import subprocess
import os
import re
import sys
import tarfile
import tempfile
import types
import unittest
import zipfile
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "server", "vm"))
import ayudante as a  # noqa: E402


def jar(modid, version="1.0", archivo="META-INF/mods.toml", extra=""):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        z.writestr(archivo, 'modLoader="javafml"\n%s\n[[mods]]\nmodId="%s"\nversion="%s"\ndisplayName="Mod %s"\n'
                            '[[dependencies.%s]]\nmodId="forge"\n' % (extra, modid, version, modid, modid))
    return b.getvalue()


class Prueba(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        a.RAIZ = self.tmp.name
        self.addCleanup(setattr, a, "backup_crear", a.backup_crear)
        self.addCleanup(setattr, a, "corriendo", a.corriendo)
        self.addCleanup(setattr, a, "correr", a.correr)
        self.corriendo = a.corriendo
        a.corriendo = lambda sid: False
        a.emitir = lambda *_: None

    def tearDown(self):
        self.tmp.cleanup()

    def subir(self, archivos, nombre="pack.zip"):
        a.subida_crear({"subida": "s"})
        with zipfile.ZipFile(a.ruta(".subidas", "s", nombre), "w") as z:
            for n, c in archivos.items():
                z.writestr(n, c)

    def test_paquete_con_carpeta_adentro(self):
        self.subir({"Mi-mods/mods/uno.jar": jar("uno"), "Mi-mods/config/uno.toml": "x",
                    "Mi-mods/world/level.dat": "x", "Mi-mods/run.sh": "x", "Mi-mods/server.properties": "x",
                    "Mi-mods/forge-1.20.1-47.4.32-installer.jar": "x"})
        r = a.pack_analizar({"subida": "s"})
        self.assertEqual((r["mods"], r["minecraft"], r["forge"], r["carpetas"]), (1, "1.20.1", "47.4.32", ["config"]))
        a.pack_aplicar({"id": "m", "subida": "s", "reemplazar": True})
        self.assertEqual(sorted(os.listdir(a.ruta("m", "data"))), ["config", "mods"])
        self.assertEqual(a.mods({"id": "m"})[0]["titulo"], "Mod uno")

    def test_crossplay_acepta_fabric_y_rechaza_forge(self):
        fabric = io.BytesIO()
        with zipfile.ZipFile(fabric, "w") as z:
            z.writestr("fabric.mod.json", json.dumps({"id": "uno", "name": "Uno", "version": "1", "environment": "client"}))
        a.subida_crear({"subida": "s"})
        for n, c in (("uno.jar", fabric.getvalue()), ("dos.jar", jar("dos"))):
            with open(a.ruta(".subidas", "s", n), "wb") as f:
                f.write(c)
        r = a.mods_agregar({"id": "c", "tipo": "fabric", "subida": "s"})
        self.assertEqual((r["agregados"], r["rechazados"]), (["uno.jar"], [{"archivo": "dos.jar", "cargador": "forge"}]))
        m = a.mods({"id": "c", "huellas": True})[0]
        self.assertEqual((m["solo_cliente"], m["sha1"]), (True, hashlib.sha1(fabric.getvalue()).hexdigest()))

    def test_geyser_deja_entrar_sin_cuenta_de_java(self):
        a.preparar_geyser("c")
        r = a.ruta("c", "data", "config", "Geyser-Fabric", "config.yml")
        with open(r, "w") as f:
            f.write("bedrock:\n  port: 19132\njava:\n  auth-type: online\n")
        a.preparar_geyser("c")
        with open(r) as f:
            self.assertEqual(f.read(), "bedrock:\n  port: 19132\njava:\n  auth-type: floodgate\n")

    def armar_mundo(self):
        uno, dos = "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222"
        archivos = ["level.dat", "region/r.0.0.mca", "datapacks/x.zip", "DIM1/a", "DIM-1/a",
                    "dimensions/minecraft/the_nether/a", "dimensions/minecraft/overworld/a"]
        for u in (uno, dos):
            archivos += ["playerdata/%s.dat" % u, "stats/%s.json" % u, "players/data/%s.dat" % u, "players/advancements/%s.json" % u]
        for n in archivos:
            r = os.path.join(a.ruta("m"), "data", "world", n)
            os.makedirs(os.path.dirname(r), exist_ok=True)
            open(r, "w").close()
        for n, texto in (("server.properties", "level-seed=5\nlevel-name=world\n"), ("ops.json", "[]"),
                         ("usercache.json", json.dumps([{"uuid": uno, "name": "Uno"}]))):
            with open(a.ruta("m", "data", n), "w") as f:
                f.write(texto)
        self.copias = []
        a.backup_crear = lambda d: self.copias.append(d["tipo"])
        self.en_linea("")
        return uno, dos

    def en_linea(self, texto):
        anterior, a.rcon = a.rcon, lambda *x, **y: types.SimpleNamespace(stdout=texto)
        self.addCleanup(setattr, a, "rcon", anterior)

    def quedan(self):
        base = a.ruta("m", "data", "world")
        return sorted(os.path.relpath(os.path.join(c, n), base).replace(os.sep, "/") for c, _, l in os.walk(base) for n in l)

    def test_reiniciar_un_jugador_y_despues_todos(self):
        uno, dos = self.armar_mundo()
        self.assertEqual({j["nombre"] for j in a.jugadores({"id": "m"})}, {"Uno", ""})
        a.limpiar({"id": "m", "que": "jugadores", "jugador": uno})
        self.assertFalse([n for n in self.quedan() if uno in n])
        self.assertEqual(len([n for n in self.quedan() if dos in n]), 4)
        a.limpiar({"id": "m", "que": "jugadores"})
        self.assertEqual(len(self.quedan()), 7)
        self.assertEqual(self.copias, ["mundo", "mundo"])
        with self.assertRaises(a.Falla):
            a.limpiar({"id": "m", "que": "jugadores", "jugador": "../x"})

    def test_comandos_solo_para_los_elegidos(self):
        uno, _ = self.armar_mundo()
        archivo = a.ruta("m", "data", "ops.json")
        dichos = []

        def rcon(sid, orden, timeout=15):
            if orden != "list uuids":
                dichos.append(orden)
            cual, _, nombre = orden.partition(" ")
            hay = [o for o in a.leer_json(archivo, []) if o["name"] != nombre]
            if cual == "op":
                hay.append({"name": nombre})
            if cual in ("op", "deop"):
                a.escribir(archivo, json.dumps(hay))
            return types.SimpleNamespace(returncode=0, stdout="")

        for nombre, falso in (("rcon", rcon), ("corriendo", lambda sid: True)):
            self.addCleanup(setattr, a, nombre, getattr(a, nombre))
            setattr(a, nombre, falso)
        guardar = lambda activo, nombres: a.comandos_guardar({"id": "m", "activo": activo, "nombres": nombres, "avisar": True})
        a.escribir(archivo, json.dumps([{"name": "Consola"}]))
        a.escribir(a.ruta("m", "data", "usercache.json"), json.dumps([{"name": "Ana", "uuid": uno}, {"name": "Nadie", "uuid": "1"}]))
        self.assertEqual(a.comandos({"id": "m"}), {"activo": True, "nombres": ["Consola"], "pendientes": []})
        self.assertEqual(guardar(True, ["ana", "Nadie"]), {"activo": True, "nombres": ["ana", "Nadie"], "pendientes": ["Nadie"], "fallaron": ["Nadie"]})
        self.assertEqual(dichos, ["op Ana", "deop Consola"])
        self.assertEqual(guardar(False, ["Ana"]), {"activo": False, "nombres": ["Ana"], "pendientes": [], "fallaron": []})
        self.assertTrue(dichos[-1].startswith("tellraw @a "))
        a.corriendo = lambda sid: False
        with self.assertRaises(a.Falla):
            guardar(True, ["Ana"])
        self.assertEqual(guardar(False, ["Ana", "Beto"])["nombres"], ["Ana", "Beto"])

    def test_dormir_pide_la_cantidad_justa(self):
        for n in range(1, 100):
            for dormir, quiero in (({"tipo": "mitad"}, max(1, n // 2)), ({"tipo": "fija", "cuantos": 3}, min(n, 3))):
                pide = max(1, -(-n * a.porcentaje_dormir(dormir, n) // 100))
                self.assertEqual(pide, quiero, (n, dormir))

    def test_reglas_leidas_y_cambiadas(self):
        self.armar_mundo()
        valores = {"pvp": "true", "players_sleeping_percentage": "100", "mod:algo": "3"}
        ordenes = []

        def varios(sid, lista):
            salida = []
            for orden in lista:
                _, nombre, *valor = orden.split()
                if valor:
                    ordenes.append(orden)
                    valores[nombre] = valor[0] if nombre != "mod:algo" else "3"
                salida.append("> Game rule %s is currently set to %s" % (nombre, valores[nombre]))
            return "\n".join(salida)

        def rcon(sid, orden, timeout=15):
            ordenes.append(orden)
            return types.SimpleNamespace(stdout="".join("/gamerule %s [<value>]" % n for n in ["minecraft:pvp", *valores]))

        for nombre, falso in (("rcon", rcon), ("rcon_varios", varios), ("corriendo", lambda sid: True)):
            self.addCleanup(setattr, a, nombre, getattr(a, nombre))
            setattr(a, nombre, falso)
        r = a.reglas_guardar({"id": "m", "cambios": {"pvp": "false", "mod:algo": "9", "no_existe": "1"}, "dormir": {"tipo": "mitad"}})
        self.assertEqual((r["reglas"]["pvp"], r["fallaron"], r["dormir"]), ("false", ["mod:algo", "no_existe"], {"tipo": "mitad"}))
        self.assertIn("reload", ordenes)
        self.assertNotIn("gamerule no_existe 1", ordenes)
        r = a.reglas_guardar({"id": "m", "cambios": {}, "dormir": {"tipo": "porcentaje", "cuantos": 40}})
        self.assertEqual((r["reglas"]["players_sleeping_percentage"], r["dormir"], r["fallaron"]), ("40", None, []))
        limpiar = lambda **k: a.reglas_guardar({"id": "m", "cambios": {}, "dormir": None, "limpieza": k})["limpieza"]
        a.rcon_varios = lambda sid, lista: varios(sid, [o for o in lista if o.startswith("gamerule")])
        self.assertEqual(limpiar(activo=True, horas=12), {"activo": True, "horas": 12})
        with open(os.path.join(a.carpeta_paquete("m", "gestor-limpieza"), "data", "limpieza", "function", "segundo.mcfunction"), encoding="utf-8") as f:
            segundo = f.read()
        self.assertEqual(segundo.count("se borran en"), 6)
        self.assertIn("escribí /trigger posponer", segundo)
        self.assertEqual(a.leer_json(a.ruta("m", "data", "config", "melius-commands", "commands", "limpiar.json"))["id"], "limpiar")
        self.assertIsNone(limpiar(activo=False, horas=12))
        self.assertFalse(os.path.exists(a.ruta("m", "data", "config", "melius-commands", "commands", "limpiar.json")))
        tpa = lambda activo: a.reglas_guardar({"id": "m", "cambios": {}, "dormir": None, "tpa": {"activo": activo}})["tpa"]
        comandos = lambda: sorted(os.listdir(a.ruta("m", "data", "config", "melius-commands", "commands")))
        self.assertEqual(tpa(True), {"activo": True})
        self.assertEqual(comandos(), ["tpa.json", "tpaccept.json", "tpaceptar.json"])
        self.assertIsNone(tpa(False))
        self.assertEqual(comandos(), [])
        waypoints = lambda activo: a.reglas_guardar({"id": "m", "cambios": {}, "dormir": None, "waypoints": {"activo": activo}})["waypoints"]
        self.assertEqual(waypoints(True), {"activo": True})
        self.assertEqual(comandos(), ["ir.json", "teleport.json"])
        solo_admin = a.leer_json(a.archivo_waypoints("m"))[1]["regexes"]
        nodos = ("teleport.destination", "teleport.targets.location", "teleport.location", "teleport.gestor")
        self.assertEqual([n for n in nodos if any(re.fullmatch(r, n) for r in solo_admin)], list(nodos[:2]))
        self.assertIsNone(waypoints(False))
        self.assertEqual(comandos(), [])
        a.corriendo = lambda sid: False
        with self.assertRaises(a.Falla):
            a.reglas({"id": "m"})

    def test_reinicios_en_hora_de_argentina(self):
        self.armar_mundo()
        a.escribir(a.ruta("m", "compose.json"), "{}")
        tabla = ["0 3 * * * otra-cosa\n"]

        def correr(args, timeout=60, **k):
            if args == ["crontab", "-"]:
                tabla[0] = k["input"]
            return types.SimpleNamespace(returncode=0, stdout=tabla[0])

        for nombre, falso in (("correr", correr), ("en_el_sistema", a.en_el_sistema)):
            self.addCleanup(setattr, a, nombre, getattr(a, nombre))
            setattr(a, nombre, falso)
        if hasattr(a.time, "tzset"):
            os.environ["TZ"] = "UTC"
            a.time.tzset()
            self.assertEqual([a.en_el_sistema(h) for h in ("06:00", "18:00", "00:02")], ["55 8", "55 20", "57 2"])
        for _ in range(2):
            self.assertEqual(a.reinicios_guardar({"id": "m", "horas": ["06:00", "18:00"]}), {"horas": ["06:00", "18:00"]})
        lineas = tabla[0].splitlines()
        self.assertEqual((len(lineas), lineas[0]), (3, "0 3 * * * otra-cosa"))
        self.assertIn(" reinicio_programado ", lineas[1])
        a.reinicios_guardar({"id": "m", "horas": []})
        self.assertEqual(tabla[0], "0 3 * * * otra-cosa\n")

    def test_foto_del_servidor(self):
        self.armar_mundo()
        self.assertEqual(a.icono({"id": "m"}), {"png": None})
        png = lambda lado: base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"\0\0\0\rIHDR" + lado.to_bytes(4, "big") * 2 + b"resto").decode()
        a.icono_guardar({"id": "m", "png": png(64)})
        self.assertEqual(a.icono({"id": "m"})["png"], png(64))
        for mala in (png(128), base64.b64encode(b"GIF89a").decode()):
            with self.assertRaises(a.Falla):
                a.icono_guardar({"id": "m", "png": mala})
        a.icono_guardar({"id": "m", "png": None})
        self.assertEqual(a.icono({"id": "m"}), {"png": None})

    def test_quien_acaba_de_entrar_figura_antes_del_primer_guardado(self):
        uno, _ = self.armar_mundo()
        nuevo = "560f54ed-f306-32a8-bea3-975153ba7c77"
        self.en_linea("There are 2 of a max of 1000 players online: \x1b[0m.Ana (%s), Uno (%s)\n" % (nuevo, uno))
        lista = {j["id"]: j for j in a.jugadores({"id": "m"})}
        self.assertEqual(len(lista), 3)
        self.assertEqual((lista[nuevo]["nombre"], lista[nuevo]["visto"], lista[nuevo]["conectado"]), (".Ana", None, True))
        self.assertTrue(lista[uno]["conectado"] and lista[uno]["visto"])

    def test_nether_y_mundo_nuevo(self):
        self.armar_mundo()
        a.limpiar({"id": "m", "que": "nether"})
        self.assertFalse([n for n in self.quedan() if "nether" in n or "DIM-1" in n])
        self.assertIn("DIM1/a", self.quedan())
        a.limpiar({"id": "m", "que": "mundo"})
        self.assertEqual(self.quedan(), ["datapacks/x.zip"])
        self.assertTrue(os.path.exists(a.ruta("m", "data", "ops.json")))
        with open(a.ruta("m", "data", "server.properties")) as f:
            self.assertIn("level-seed=\n", f.read())

    def test_no_reinicia_prendido(self):
        self.armar_mundo()
        a.corriendo = lambda sid: True
        with self.assertRaises(a.Falla):
            a.limpiar({"id": "m", "que": "todo"})

    def test_docker_inaccesible_no_equivale_a_apagado(self):
        with patch.object(a, "correr", return_value=a.subprocess.CompletedProcess([], 1, "", "Permission denied")):
            self.assertRaises(a.Falla, self.corriendo, "m")

    def test_descargar_mods_solo_lleva_los_activos(self):
        os.makedirs(a.ruta("m", "data", "mods"))
        for n, m in (("uno.jar", "uno"), ("dos.jar.disabled", "dos"), ("g.jar", "geyser-fabric")):
            with open(a.ruta("m", "data", "mods", n), "wb") as f:
                f.write(jar(m))
        r = a.mods_empaquetar({"id": "m", "subida": "s", "leeme": "hola", "sin": ["geyser-fabric"]})
        with zipfile.ZipFile(r["ruta"]) as z:
            self.assertEqual(z.namelist(), ["mods/uno.jar", "LEEME.txt"])

    def simular_backup(self, codigos, prendido=True):
        os.makedirs(a.ruta("m", "data", "world"))
        self.pedidos = []

        def correr(args, timeout=60, **kw):
            pedido = " ".join(args)
            self.pedidos.append(pedido)
            if args[0] == "tar":
                open(args[args.index("-cf") + 1], "w").close()
            codigo = next((c for clave, c in codigos.items() if clave in pedido), 0)
            return subprocess.CompletedProcess(args, codigo, "", "")
        a.correr, a.corriendo = correr, lambda sid: prendido
        return a.backup_crear({"id": "m", "tipo": "mundo"})

    def test_backup_prendido_tolera_un_archivo_que_cambia(self):
        self.assertTrue(self.simular_backup({"tar": 1})["archivo"])

    def test_backup_falla_si_se_corta_o_si_cambia_apagado(self):
        with self.assertRaises(a.Falla):
            self.simular_backup({"tar": -9})
        shutil.rmtree(a.ruta("m"))
        with self.assertRaises(a.Falla):
            self.simular_backup({"tar": 1}, prendido=False)

    def test_backup_mientras_arranca_dice_que_hay_que_esperar(self):
        with self.assertRaisesRegex(a.Falla, "arrancar"):
            self.simular_backup({"rcon-cli": 1})

    def test_apagado_se_reconoce_en_cualquier_docker(self):
        for texto in ("Error: No such object: mc-m", "error: no such object: mc-m"):
            a.correr = lambda args, texto=texto: subprocess.CompletedProcess(args, 1, "", texto)
            self.assertFalse(a.corriendo("m"))

    def test_volver_a_agregar_un_mod_desactivado(self):
        for _ in range(2):
            os.makedirs(a.ruta(".subidas", "s"))
            with open(a.ruta(".subidas", "s", "uno.jar"), "wb") as f:
                f.write(jar("uno"))
            a.mods_agregar({"id": "m", "subida": "s"})
            a.mods_activar({"id": "m", "archivos": ["uno.jar"], "activo": False})
        self.assertEqual(os.listdir(a.ruta("m", "data", "mods")), ["uno.jar.disabled"])

    def test_restaurar_un_backup_danado_en_el_medio(self):
        os.makedirs(a.ruta("backups", "m"))
        datos = bytearray(gzip.compress(os.urandom(5000) + bytes(50000)))
        datos[12] = 0xFF
        with open(a.ruta("backups", "m", "x.tar.gz"), "wb") as f:
            f.write(datos)
        a.corriendo = lambda sid: False
        with self.assertRaisesRegex(a.Falla, "dañado"):
            a.backup_restaurar({"id": "m", "archivo": "x.tar.gz"})

    def test_codigo_y_cuenta_para_consolas(self):
        pide = "To sign in, use a web browser to open the page https://www.microsoft.com/link and enter the code ABCD1234 to authenticate."
        self.assertEqual(a.cuenta_consolas(""), {"estado": "esperando"})
        self.assertEqual(a.cuenta_consolas(pide), {"estado": "codigo", "codigo": "ABCD1234"})
        entro = pide + "\n[Primary Session] Successfully authenticated as Bot (123)"
        self.assertEqual(a.cuenta_consolas(entro), {"estado": "lista", "nombre": "Bot"})

    def test_no_baja_mods_de_otro_sitio(self):
        with self.assertRaises(a.Falla):
            a.mods_bajar({"id": "c", "subida": "s", "archivos": [{"destino": "x.jar", "url": "https://otro.com/x.jar", "sha512": ""}]})

    def test_reemplazar_y_sumar(self):
        self.subir({"mods/uno.jar": jar("uno")})
        a.pack_aplicar({"id": "m", "subida": "s", "reemplazar": True})
        a.backup_crear = lambda d: None
        self.subir({"mods/dos.jar": jar("dos")})
        a.pack_aplicar({"id": "m", "subida": "s", "reemplazar": False})
        self.assertEqual(len(a.mods({"id": "m"})), 2)
        self.subir({"mods/tres.jar": jar("tres")})
        a.pack_aplicar({"id": "m", "subida": "s", "reemplazar": True})
        self.assertEqual([m["archivo"] for m in a.mods({"id": "m"})], ["tres.jar"])

    def test_curseforge_sin_mods(self):
        self.subir({"manifest.json": json.dumps({"manifestType": "minecraftModpack", "name": "P", "files": [{}, {}],
                    "minecraft": {"version": "1.20.1", "modLoaders": [{"id": "forge-47.2.0"}]}})})
        self.assertEqual(a.pack_analizar({"subida": "s"})["sin_bajar"], 2)
        with self.assertRaises(a.Falla):
            a.pack_aplicar({"id": "m", "subida": "s", "reemplazar": True})

    def test_mrpack(self):
        def indice(url, deps):
            return json.dumps({"name": "P", "dependencies": deps, "files": [
                {"path": "mods/x.jar", "downloads": [url], "hashes": {"sha512": hashlib.sha512(b"").hexdigest()}},
                {"path": "mods/c.jar", "downloads": [url], "hashes": {"sha512": ""}, "env": {"server": "unsupported"}}]})
        deps = {"minecraft": "1.20.1", "forge": "47.4.32"}
        self.subir({"modrinth.index.json": indice("https://cdn.modrinth.com/x.jar", deps), "overrides/config/a": "1"})
        r = a.pack_analizar({"subida": "s"})
        self.assertEqual((r["mods"], r["forge"], r["carpetas"]), (1, "47.4.32", ["config"]))
        self.subir({"modrinth.index.json": indice("https://malo.example/x.jar", deps)})
        self.assertRaises(a.Falla, a.pack_analizar, {"subida": "s"})
        self.subir({"modrinth.index.json": indice("https://cdn.modrinth.com/x.jar", {"minecraft": "1", "fabric-loader": "1"})})
        self.assertRaises(a.Falla, a.pack_analizar, {"subida": "s"})

    def test_rutas_peligrosas(self):
        self.subir({"mods/a.jar": jar("a"), "../../fuera.txt": "x"})
        self.assertRaises(a.Falla, a.pack_analizar, {"subida": "s"})
        self.assertRaises(a.Falla, a.mods_borrar, {"id": "m", "archivos": ["../x.jar"]})
        self.assertRaises(a.Falla, a.ruta, "..", "x")

    def test_agregar_activar_borrar(self):
        a.subida_crear({"subida": "s"})
        for n, c in {"uno-1.jar": jar("uno"), "fab.jar": jar("f", archivo="fabric.mod.json"), "mal.jar": b"no"}.items():
            with open(a.ruta(".subidas", "s", n), "wb") as f:
                f.write(c)
        r = a.mods_agregar({"id": "m", "subida": "s"})
        self.assertEqual((r["agregados"], len(r["rechazados"])), (["uno-1.jar"], 2))
        a.subida_crear({"subida": "s"})
        with open(a.ruta(".subidas", "s", "uno-2.jar"), "wb") as f:
            f.write(jar("uno", "2.0"))
        self.assertEqual(a.mods_agregar({"id": "m", "subida": "s"})["reemplazados"], ["uno-1.jar"])
        a.mods_activar({"id": "m", "archivos": ["uno-2.jar"], "activo": False})
        self.assertEqual([m["activo"] for m in a.mods({"id": "m"})], [False, False])
        a.mods_borrar({"id": "m", "archivos": ["uno-1.jar.disabled"]})
        self.assertEqual(len(a.mods({"id": "m"})), 1)

    def test_motivos(self):
        linea = "\tMod §ejei§r requires §6mezz_config§r §o0.6.10 or above, and below 1.0.0§r\n"
        self.assertEqual(a.motivos(linea * 2), ["A jei le falta mezz_config (0.6.10 or above, and below 1.0.0)."])
        self.assertEqual(a.motivos("todo bien"), [])

    def test_importar_mundo(self):
        self.subir({"MiMundo/level.dat": "x", "MiMundo/region/r.0.0.mca": "y", "MiMundo/session.lock": "z"})
        a.mundo_importar({"id": "m", "subida": "s"})
        self.assertEqual(sorted(os.listdir(a.ruta("m", "data", "world"))), ["level.dat", "region"])

    def test_mundo_fuera_de_data(self):
        os.makedirs(a.ruta("m", "data"))
        os.makedirs(a.ruta("otro", "data"))
        a.escribir(a.ruta("m", "data", "server.properties"), "level-name=../../otro/data")
        a.escribir(a.ruta("otro", "data", "nivel"), "x")
        a.backup_crear = lambda d: None
        self.assertRaises(a.Falla, a.limpiar, {"id": "m", "que": "mundo"})
        self.assertTrue(os.path.isfile(a.ruta("otro", "data", "nivel")))

    def test_pack_no_pisa_mundo_con_otro_nombre(self):
        os.makedirs(a.ruta("m", "data", "Isla"))
        a.escribir(a.ruta("m", "data", "server.properties"), "level-name=Isla")
        a.escribir(a.ruta("m", "data", "Isla", "level.dat"), "original")
        self.subir({"mods/uno.jar": jar("uno"), "Isla/level.dat": "otro"})
        a.backup_crear = lambda d: None
        a.pack_aplicar({"id": "m", "subida": "s", "reemplazar": True})
        with open(a.ruta("m", "data", "Isla", "level.dat")) as f:
            self.assertEqual(f.read(), "original")

    def test_respalda_config_sin_mundo_ni_mods(self):
        os.makedirs(a.ruta("m", "data", "config"))
        a.escribir(a.ruta("m", "data", "config", "algo"), "x")
        with patch.object(a, "backup_crear", side_effect=a.Falla("sin espacio")):
            self.assertRaises(a.Falla, a.limpiar, {"id": "m", "que": "todo"})
        self.assertTrue(os.path.isfile(a.ruta("m", "data", "config", "algo")))

    def test_dos_versiones_en_una_subida(self):
        a.subida_crear({"subida": "s"})
        for v in ("1", "2"):
            with open(a.ruta(".subidas", "s", v + ".jar"), "wb") as f:
                f.write(jar("uno", v))
        a.mods_agregar({"id": "m", "subida": "s"})
        self.assertEqual([m["version"] for m in a.mods({"id": "m"}) if m["activo"]], ["2"])

    def test_activar_no_pisa_otro_jar(self):
        os.makedirs(a.ruta("m", "data", "mods"))
        for n in ("uno.jar", "uno.jar.disabled"):
            a.escribir(a.ruta("m", "data", "mods", n), n)
        self.assertRaises(a.Falla, a.mods_activar, {"id": "m", "archivos": ["uno.jar.disabled"], "activo": True})
        self.assertEqual(len(a.mods({"id": "m"})), 2)

    def test_tar_interrumpido_no_autoriza_borrar(self):
        os.makedirs(a.ruta("m", "data", "world"))
        a.escribir(a.ruta("m", "data", "world", "level.dat"), "x")
        def cortado(args, timeout):
            a.escribir(args[args.index("-cf") + 1], "incompleto")
            return a.subprocess.CompletedProcess(args, -9, "", "")
        with patch.object(a, "correr", cortado):
            self.assertRaises(a.Falla, a.limpiar, {"id": "m", "que": "mundo"})
        self.assertTrue(os.path.isfile(a.ruta("m", "data", "world", "level.dat")))
        self.assertEqual(a.backups({"id": "m"}), [])

    def test_reactiva_guardado_tras_timeout(self):
        os.makedirs(a.ruta("m", "data", "world"))
        a.corriendo = lambda sid: True
        error = a.subprocess.TimeoutExpired("save-off", 15)
        with patch.object(a, "rcon", side_effect=[error, a.subprocess.CompletedProcess([], 0)]) as rcon:
            self.assertRaises(type(error), a.backup_crear, {"id": "m", "tipo": "mundo"})
            self.assertEqual(rcon.call_args.args, ("m", "save-on"))

    def test_backup_mismo_nombre_y_segundo(self):
        os.makedirs(a.ruta("m", "data", "world"))
        def comprimir(args, timeout):
            a.escribir(args[args.index("-cf") + 1], "backup")
            return a.subprocess.CompletedProcess(args, 0)
        with patch.object(a, "correr", comprimir), patch.object(a.time, "strftime", return_value="fecha"):
            for _ in range(2):
                a.backup_crear({"id": "m", "tipo": "mundo"})
        self.assertEqual(len(a.backups({"id": "m"})), 2)

    def restaurar(self, enlace=False):
        os.makedirs(a.ruta("backups", "m"))
        r = a.ruta("backups", "m", "b.tar.gz")
        with tarfile.open(r, "w:gz") as t:
            t.addfile(tarfile.TarInfo("world/level.dat"))
            if enlace:
                link = tarfile.TarInfo("world/playerdata")
                link.type, link.linkname = tarfile.SYMTYPE, "../../mods"
                t.addfile(link)
        a.escribir(r + ".json", json.dumps({"tipo": "mundo", "partes": ["world"]}))
        a.backup_restaurar({"id": "m", "archivo": "b.tar.gz"})

    def test_restaurar_quita_operadores_posteriores(self):
        self.armar_mundo()
        self.restaurar()
        self.assertFalse(os.path.exists(a.ruta("m", "data", "ops.json")))

    def test_restaurar_rechaza_enlaces(self):
        self.armar_mundo()
        self.assertRaises(a.Falla, self.restaurar, True)
        self.assertEqual(self.copias, [])


if __name__ == "__main__":
    unittest.main()
