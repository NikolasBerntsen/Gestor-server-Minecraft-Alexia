"""Corre en la VM (Python 3.8+, sin dependencias). Lo llama server/ayudante.js.

Uso: ayudante.py CARPETA ACCION DATOS_EN_BASE64
Escribe líneas "@P {avance}", "@R {resultado}" o "@E mensaje".
"""
import base64
import calendar
import concurrent.futures
import gzip
import hashlib
import io
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tarfile
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
import zlib

RAIZ = ""

# De un paquete de servidor no se copia nada que pise el mundo, el servidor instalado o los permisos.
CARPETAS_IGNORADAS = {
    "world", "world_nether", "world_the_end", "saves", "libraries", "versions", "logs", "crash-reports", "screenshots", "shaderpacks",
    "backups", "simplebackups", "__macosx", "java", "jre", "jdk", "runtime", "cache", "downloads", "local",
}
HOSTS_MRPACK = {"cdn.modrinth.com", "github.com", "raw.githubusercontent.com", "gitlab.com"}
SOLO_CLIENTE = {"oculus", "rubidium", "optifine", "magnesium"}
DEL_MUNDO = ["ops.json", "whitelist.json", "banned-players.json", "banned-ips.json"]
FUERA_DEL_COMPLETO = ["libraries", "logs", "crash-reports", "cache", "versions", ".cache"]


class Falla(Exception):
    pass


def emitir(marca, dato):
    print("@%s %s" % (marca, json.dumps(dato, ensure_ascii=True)), flush=True)


def avance(msg, pct=None):
    emitir("P", {"msg": msg, "pct": pct})


def ruta(*partes):
    base = os.path.realpath(RAIZ)
    r = os.path.abspath(os.path.join(base, *partes))
    if not r.startswith(base + os.sep) or os.path.realpath(r) != r:
        raise Falla("Ruta inválida.")
    return r


def nombre_simple(n):
    if not n or n in (".", "..") or "/" in n or "\\" in n or "\0" in n:
        raise Falla("Nombre de archivo inválido.")
    return n


def correr(args, timeout=60, **kw):
    return subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout,
                          universal_newlines=True, **kw)


def contenedor(sid):
    return "mc-" + sid


def leer_json(r, defecto=None):
    try:
        with open(r, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return defecto


def escribir(r, texto):
    parcial = r + ".parcial"
    with open(parcial, "w", encoding="utf-8") as f:
        f.write(texto)
    os.replace(parcial, r)


def corriendo(sid):
    r = correr(["docker", "inspect", "-f", "{{.State.Running}}", contenedor(sid)])
    if r.returncode == 0 and r.stdout.strip() in ("true", "false"):
        return r.stdout.strip() == "true"
    if re.search("no such (object|container)", r.stderr, re.I):
        return False
    raise Falla("No pude comprobar si el servidor está apagado. Revisá Docker.")


def exigir_apagado(sid):
    if corriendo(sid):
        raise Falla("Primero apagá el servidor.")


def rcon(sid, *cmd, timeout=15):
    return correr(["docker", "exec", contenedor(sid), "rcon-cli"] + list(cmd), timeout)


# ---------------------------------------------------------------- estado

def motivos(texto):
    """Busca en los logs por qué no arranca. Devuelve frases para mostrar, sin repetir."""
    texto = re.sub(r"\x1b\[[0-9;?]*[a-zA-Z]|§.|\r", "", texto)
    frases = []
    for mod, pide, version in re.findall(r"Mod (\S+) requires (\S+) ([^\n]+)", texto):
        frases.append("A %s le falta %s (%s)." % (mod, pide, version.strip()))
    if "OutOfMemoryError" in texto:
        frases.append("Se quedó sin memoria: subila en Ajustes.")
    if re.search(r"invalid dist DEDICATED_SERVER|net/minecraft/client/", texto):
        frases.append("Hay un mod que es solo para el jugador: buscá su nombre en la consola y desactivalo.")
    return list(dict.fromkeys(frases))[:6]


def estado_de(sid):
    datos = {"id": sid, "config": leer_json(ruta(sid, "gestor.json")), "estado": "apagado", "jugadores": None,
             "hay_mundo": os.path.isfile(os.path.join(carpeta_mundo(sid), "level.dat"))}
    r = correr(["docker", "inspect", contenedor(sid)])
    if r.returncode != 0:
        return datos
    ficha = json.loads(r.stdout)[0]
    st = ficha["State"]
    sano = (st.get("Health") or {}).get("Status") == "healthy"
    if st.get("Restarting") or (st["Running"] and ficha["RestartCount"] > 0 and not sano):
        datos["estado"] = "fallando"
    elif st["Running"]:
        datos["estado"] = "prendido" if sano else "arrancando"
        datos["desde"] = st["StartedAt"]
    elif st["ExitCode"] not in (0, 130, 137, 143):
        datos["estado"] = "fallando"
    if datos["estado"] == "fallando":
        logs = correr(["docker", "logs", "--tail", "600", contenedor(sid)])
        datos["motivos"] = motivos(logs.stdout + logs.stderr)
    if datos["estado"] == "prendido" and (datos["config"] or {}).get("consolas"):
        logs = correr(["docker", "logs", "--since", st["StartedAt"], contenedor(sid)])
        datos["consolas"] = cuenta_consolas(logs.stdout + logs.stderr)
    if datos["estado"] == "prendido":
        try:
            # "There are 1 of a max of 10 players online: a" o, en versiones viejas, "There are 1/10 players online:"
            m = re.search(r"(\d+)\D+?(\d+) players online:?\s*(.*)", rcon(sid, "list", timeout=6).stdout, re.S)
            if m:
                nombres = re.sub(r"\x1b\[[0-9;]*m|§.", "", m.group(3))
                datos["jugadores"] = {"conectados": int(m.group(1)), "maximo": int(m.group(2)),
                                      "nombres": [n.strip() for n in nombres.split(",") if n.strip()]}
        except subprocess.TimeoutExpired:
            pass
    return datos


def consumo():
    r = correr(["docker", "stats", "--no-stream", "--format", "{{json .}}"], 20)
    usos = {}
    for linea in r.stdout.splitlines():
        d = json.loads(linea)
        usos[d["Name"]] = {"cpu": d["CPUPerc"], "ram": d["MemUsage"].split(" / ")[0]}
    return usos


def estado(d):
    mem = {}
    with open("/proc/meminfo") as f:
        for linea in f:
            clave, valor = linea.split(":")
            mem[clave] = int(valor.split()[0]) * 1024
    disco = shutil.disk_usage(RAIZ)
    with concurrent.futures.ThreadPoolExecutor() as ex:
        usos = ex.submit(consumo)
        servidores = list(ex.map(estado_de, d["servidores"]))
        usos = usos.result()
    for s in servidores:
        s["uso"] = usos.get(contenedor(s["id"]))
    return {"servidores": servidores,
            "vm": {"ram_total": mem["MemTotal"], "ram_libre": mem["MemAvailable"], "nucleos": os.cpu_count(),
                   "disco_total": disco.total, "disco_libre": disco.free}}


def guardar_config(d):
    carpeta = ruta(d["id"])
    os.makedirs(os.path.join(carpeta, "data"), exist_ok=True)
    escribir(os.path.join(carpeta, "compose.json"), json.dumps(d["compose"], indent=2))
    escribir(os.path.join(carpeta, ".env"), "UID_VM=%d\nGID_VM=%d\n" % (os.getuid(), os.getgid()))
    escribir(os.path.join(carpeta, "gestor.json"), json.dumps(d["config"], indent=2, ensure_ascii=False))
    return True


def icono(d):
    r = ruta(d["id"], "data", "server-icon.png")
    if not os.path.isfile(r) or os.path.getsize(r) > 100000:
        return {"png": None}
    with open(r, "rb") as f:
        return {"png": base64.b64encode(f.read()).decode()}


def icono_guardar(d):
    r = ruta(d["id"], "data", "server-icon.png")
    if d["png"] is None:
        borrar(r)
        return True
    datos = base64.b64decode(d["png"])
    # Minecraft ignora la foto si no es un PNG de 64x64.
    if datos[:8] != b"\x89PNG\r\n\x1a\n" or datos[12:24] != b"IHDR" + (64).to_bytes(4, "big") * 2:
        raise Falla("La foto tiene que ser un PNG de 64x64.")
    os.makedirs(os.path.dirname(r), exist_ok=True)
    with open(r + ".parcial", "wb") as f:
        f.write(datos)
    os.replace(r + ".parcial", r)
    return True


# ---------------------------------------------------------------- prender y apagar

def compose(sid, *args, timeout=900):
    r = correr(["docker", "compose", "-p", contenedor(sid), "-f", "compose.json"] + list(args), timeout,
               cwd=ruta(sid))
    if r.returncode != 0:
        lineas = [l for l in r.stderr.strip().splitlines() if l.strip()]
        raise Falla("Docker no pudo: " + (lineas[-1] if lineas else "error desconocido"))


def preparar_geyser(sid):
    """Con Floodgate, Bedrock entra con su cuenta de Xbox y no necesita comprar Java. Geyser completa el resto."""
    r = ruta(sid, "data", "config", "Geyser-Fabric", "config.yml")
    texto = "java:\n  auth-type: floodgate\n"
    if os.path.isfile(r):
        with open(r, encoding="utf-8") as f:
            texto = re.sub(r"^(\s*auth-type:).*$", r"\1 floodgate", f.read(), flags=re.M)
    os.makedirs(os.path.dirname(r), exist_ok=True)
    escribir(r, texto)


def preparar_consolas():
    """Baja MCXboxBroadcast, que muestra el servidor como partida de un amigo: las consolas no aceptan una IP."""
    carpeta = ruta("consolas")
    os.makedirs(os.path.join(carpeta, "mcxboxbroadcast"), exist_ok=True)
    jar = os.path.join(carpeta, "MCXboxBroadcastExtension.jar")
    try:
        pedido = urllib.request.Request("https://api.github.com/repos/MCXboxBroadcast/Broadcaster/releases/latest",
                                        headers={"User-Agent": "gestor-minecraft"})
        with urllib.request.urlopen(pedido, timeout=20) as r:
            archivo = next(a for a in json.load(r)["assets"] if a["name"] == "MCXboxBroadcastExtension.jar")
        huella = archivo["digest"].split(":")[1]
        if os.path.isfile(jar) and hash_de(jar, "sha256") == huella:
            return
        if not archivo["browser_download_url"].startswith("https://github.com/MCXboxBroadcast/Broadcaster/"):
            raise Falla("El complemento para consolas apunta a un sitio no permitido.")
        urllib.request.urlretrieve(archivo["browser_download_url"], jar + ".parcial")
        if hash_de(jar + ".parcial", "sha256") != huella:
            os.remove(jar + ".parcial")
            raise Falla("El complemento para consolas llegó dañado. Probá de nuevo.")
        os.replace(jar + ".parcial", jar)
    except (OSError, StopIteration, KeyError, AttributeError):
        # Sin conexión con GitHub alcanza con el que ya estaba.
        if not os.path.isfile(jar):
            raise Falla("No se pudo bajar el complemento para consolas. Probá en un rato.")


def cuenta_consolas(texto):
    """Lee en los logs si la cuenta para consolas está vinculada o qué código espera."""
    texto = re.sub(r"\x1b\[[0-9;?]*[a-zA-Z]", "", texto)
    estado = {"estado": "esperando"}
    for linea in texto.splitlines():
        codigo = re.search(r"enter the code (\w+) to authenticate", linea)
        if codigo:
            estado = {"estado": "codigo", "codigo": codigo.group(1)}
        elif re.search(r"Successfully authenticated as|Creation of Xbox LIVE session was successful", linea):
            nombre = re.search(r"Successfully authenticated as (.+?) \(", linea)
            estado = {"estado": "lista", "nombre": nombre.group(1) if nombre else estado.get("nombre")}
    return estado


def prender(d):
    if not os.path.isfile(ruta(d["id"], "compose.json")):
        raise Falla("Primero elegí la versión en Ajustes.")
    for otro in d.get("apagar", []):
        avance("Apagando el otro servidor y guardando su mundo")
        apagar({"id": otro})
    avance("Descargando lo necesario (la primera vez tarda)")
    compose(d["id"], "pull", "--quiet")
    config = leer_json(ruta(d["id"], "gestor.json")) or {}
    if config.get("crossplay"):
        preparar_geyser(d["id"])
    if config.get("consolas"):
        avance("Preparando la entrada para consolas")
        preparar_consolas()
    limpieza = opciones_paquete(d["id"], "gestor-limpieza")
    if limpieza:
        # El comando que muestran los avisos depende de si está el mod.
        poner_limpieza(d["id"], limpieza["horas"], bool(config.get("comandosMod")) or (config.get("comandosPropio") and tiene_melius(d["id"])))
    if os.path.isfile(ruta(d["id"], "reinicios.json")):
        copiar_programado()
    avance("Prendiendo")
    compose(d["id"], "up", "-d", "--force-recreate")
    return True


def apagar(d):
    if os.path.isfile(ruta(d["id"], "compose.json")):
        avance("Guardando el mundo y apagando")
        compose(d["id"], "stop", timeout=180)
    return True


def comando(d):
    if not corriendo(d["id"]):
        raise Falla("El servidor está apagado.")
    r = rcon(d["id"], d["comando"], timeout=30)
    if r.returncode != 0:
        raise Falla("El servidor todavía no acepta comandos. Esperá a que termine de arrancar.")
    return r.stdout.strip()


def con_permiso(sid):
    return [o["name"] for o in leer_json(ruta(sid, "data", "ops.json"), []) or []]


def comandos(d):
    """Quiénes pueden usar comandos en el juego. Suma a los que recibieron el permiso desde la consola."""
    tienen = con_permiso(d["id"])
    elegidos = leer_json(ruta(d["id"], "comandos.json"), [])
    vistos = {n.lower() for n in elegidos}
    return {"activo": bool(tienen), "nombres": elegidos + [n for n in tienen if n.lower() not in vistos],
            "pendientes": [n for n in elegidos if tienen and n.lower() not in {t.lower() for t in tienen}]}


def nombre_conocido(sid, nombre):
    """El nombre tal como entró al servidor, o None. Sin cuentas originales, `op` acepta a uno que nunca entró
    pero lo anota con otro identificador, y el permiso no le llega."""
    exacto = next((j["nombre"] for j in jugadores({"id": sid}) if j["nombre"].lower() == nombre.lower()), None)
    opciones = (leer_json(ruta(sid, "gestor.json")) or {}).get("opciones", {})
    return exacto or (nombre if opciones.get("cuentasOriginales") and not nombre.startswith(".") else None)


def comandos_guardar(d):
    sid = d["id"]
    antes = con_permiso(sid)
    quieren = {n.lower(): n for n in d["nombres"]} if d["activo"] else {}
    faltan = [n for k, n in quieren.items() if k not in {a.lower() for a in antes}]
    dar = [n for n in (nombre_conocido(sid, f) for f in faltan) if n]
    sacar = [n for n in antes if n.lower() not in quieren]
    if (faltan or sacar) and not corriendo(sid):
        raise Falla("Prendé el servidor para cambiar los comandos.")
    for orden, nombres in (("op", dar), ("deop", sacar)):
        for n in nombres:
            if rcon(sid, "%s %s" % (orden, n)).returncode != 0:
                raise Falla("El servidor todavía no acepta comandos. Esperá a que termine de arrancar.")
    if os.path.isdir(ruta(sid)):
        escribir(ruta(sid, "comandos.json"), json.dumps(d["nombres"]))
    ahora = con_permiso(sid)
    if d["avisar"] and bool(antes) != bool(ahora):
        texto = "Comandos activados para: %s" % ", ".join(ahora) if ahora else "Comandos desactivados"
        rcon(sid, "tellraw @a " + json.dumps({"text": texto, "color": "gold"}))
    # Minecraft no dice en el código de salida si pudo: se mira cómo quedó la lista.
    quedaron = {n.lower() for n in ahora}
    fallaron = [n for n in faltan if n.lower() not in quedaron] + [n for n in sacar if n.lower() in quedaron]
    return dict(comandos(d), fallaron=fallaron)


# ---------------------------------------------------------------- reglas del juego

def rcon_varios(sid, ordenes):
    r = correr(["docker", "exec", "-i", contenedor(sid), "rcon-cli"], 30, input="\n".join(ordenes) + "\n")
    return re.sub(r"\x1b\[[0-9;]*m|§.", "", r.stdout)


def carpeta_paquete(sid, nombre):
    return os.path.join(carpeta_mundo(sid), "datapacks", nombre)


def escribir_paquete(sid, nombre, espacio, opciones, funciones, momentos, detalle):
    """Un paquete de datos en el mundo. `momentos` dice qué función corre al cargar ("load") o en cada paso ("tick")."""
    archivos = {
        "pack.mcmeta": json.dumps({"pack": {"description": detalle + " (Gestor de Minecraft)", "pack_format": 15,
                                            "supported_formats": [15, 9999], "min_format": 15, "max_format": 9999}}),
        "gestor.json": json.dumps(opciones),
    }
    # Hasta la 1.20.6 las carpetas iban en plural.
    for carpeta in ("function", "functions"):
        for funcion, lineas in funciones.items():
            archivos["data/%s/%s/%s.mcfunction" % (espacio, carpeta, funcion)] = "\n".join(lineas) + "\n"
        for momento, funcion in momentos.items():
            archivos["data/minecraft/tags/%s/%s.json" % (carpeta, momento)] = json.dumps({"values": ["%s:%s" % (espacio, funcion)]})
    base = carpeta_paquete(sid, nombre)
    borrar(base)
    for ubicacion, texto in archivos.items():
        archivo = os.path.join(base, *ubicacion.split("/"))
        os.makedirs(os.path.dirname(archivo), exist_ok=True)
        escribir(archivo, texto)


def opciones_paquete(sid, nombre):
    return leer_json(os.path.join(carpeta_paquete(sid, nombre), "gestor.json"))


def reglas(d):
    """Todas las reglas que tenga esa versión, con las de los mods, y sus valores."""
    sid = d["id"]
    if not corriendo(sid):
        raise Falla("Prendé el servidor para ver y cambiar las reglas del juego.")
    nombres = [n for n in re.findall(r"/gamerule ([\w.:/-]+) \[", rcon(sid, "help gamerule").stdout) if not n.startswith("minecraft:")]
    if not nombres:
        raise Falla("El servidor todavía no acepta comandos. Esperá a que termine de arrancar.")
    leidas = re.findall(r"rule (\S+) is currently set to:? (\S+)", rcon_varios(sid, ["gamerule " + n for n in nombres]))
    return {"reglas": {n.replace("minecraft:", "", 1): v for n, v in leidas},
            "dormir": opciones_paquete(sid, "gestor-dormir"), "limpieza": opciones_paquete(sid, "gestor-limpieza"),
            "tpa": opciones_paquete(sid, "gestor-tpa"),
            "waypoints": {"activo": True} if os.path.exists(archivo_waypoints(sid)) else None, "comandosPropios": tiene_melius(sid)}


def porcentaje_dormir(dormir, jugadores):
    """Minecraft pide `jugadores * porcentaje / 100` redondeado para arriba: este da justo la cantidad buscada."""
    hacen_falta = max(1, jugadores // 2) if dormir["tipo"] == "mitad" else min(jugadores, dormir["cuantos"])
    return 100 * hacen_falta // jugadores


def poner_dormir(sid, dormir, regla):
    """Ajusta el porcentaje cuando cambia la cantidad de jugadores en el mundo normal."""
    puntos = "gestor.dormir"
    escribir_paquete(sid, "gestor-dormir", "gestor", dormir, {
        "cargar": ["scoreboard objectives add %s dummy" % puntos, "scoreboard players set #antes %s -1" % puntos],
        "contar": ["execute in minecraft:overworld store result score #ahora %s if entity @a[distance=0..,gamemode=!spectator]" % puntos,
                   "execute unless score #ahora %s = #antes %s run function gestor:ajustar" % (puntos, puntos)],
        "ajustar": ["scoreboard players operation #antes %s = #ahora %s" % (puntos, puntos)] + [
            "execute if score #ahora %s matches %d run gamerule %s %d" % (puntos, n, regla, porcentaje_dormir(dormir, n)) for n in range(1, 100)],
    }, {"load": "cargar", "tick": "contar"}, "Cuántos tienen que dormir")


def archivo_comando(sid, nombre):
    return ruta(sid, "data", "config", "melius-commands", "commands", nombre + ".json")


def poner_comando(sid, nombre, contenido):
    archivo = archivo_comando(sid, nombre)
    os.makedirs(os.path.dirname(archivo), exist_ok=True)
    escribir(archivo, json.dumps(dict(contenido, id=nombre)))


AVISOS_LIMPIEZA = {300: "5 minutos", 180: "3 minutos", 120: "2 minutos", 60: "1 minuto", 30: "30 segundos", 10: "10 segundos"}


def poner_limpieza(sid, horas, con_mod):
    """Borra los ítems del piso cada tantas horas de servidor prendido. Los jugadores lo pueden posponer o adelantar."""
    puntos, cada = "gestor.limpieza", horas * 3600
    comando = "/posponer" if con_mod else "/trigger posponer"

    def decir(quien, *partes):
        return "tellraw %s %s" % (quien, json.dumps(["", *partes], ensure_ascii=False))

    def aviso(tiempo):
        # Hasta la 1.21.4 los nombres eran otros: cada versión ignora los que no conoce.
        boton = {"text": "[Posponer 5 minutos]", "color": "green",
                 "click_event": {"action": "run_command", "command": "/trigger posponer"},
                 "clickEvent": {"action": "run_command", "value": "/trigger posponer"}}
        return decir("@a", {"text": "Los ítems del piso se borran en %s. " % tiempo, "color": "gold"}, boton,
                     {"text": " o escribí " + comando, "color": "gray"})

    si = "execute if score #falta %s matches " % puntos
    escribir_paquete(sid, "gestor-limpieza", "limpieza", {"activo": True, "horas": horas}, {
        "cargar": ["scoreboard objectives add %s dummy" % puntos, "scoreboard objectives add posponer trigger", "scoreboard objectives add limpiar trigger",
                   "execute unless score #cada %s matches %d run scoreboard players set #falta %s %d" % (puntos, cada, puntos, cada),
                   "scoreboard players set #cada %s %d" % (puntos, cada), "schedule function limpieza:segundo 1s replace"],
        "segundo": ["schedule function limpieza:segundo 1s replace", "scoreboard players enable @a posponer", "scoreboard players enable @a limpiar",
                    "scoreboard players remove #falta %s 1" % puntos,
                    "execute as @a[scores={posponer=1..}] run function limpieza:posponer", "execute as @a[scores={limpiar=1..}] run function limpieza:limpiar"]
        + [si + "%d run %s" % (s, aviso(t)) for s, t in AVISOS_LIMPIEZA.items()] + [si + "..0 run function limpieza:borrar"],
        "posponer": ["scoreboard players set @s posponer 0",
                     si + "301.. run " + decir("@s", {"text": "Todavía falta más de 5 minutos para la limpieza.", "color": "gray"}),
                     si + "..300 run function limpieza:sumar"],
        "sumar": ["scoreboard players add #falta %s 300" % puntos,
                  decir("@a", {"selector": "@s", "color": "green"}, {"text": " pospuso la limpieza 5 minutos.", "color": "gold"})],
        "limpiar": ["scoreboard players set @s limpiar 0",
                    si + "16.. run " + decir("@a", {"selector": "@s", "color": "green"}, {"text": " pidió limpiar el piso.", "color": "gold"}),
                    si + "16.. run function limpieza:adelantar"],
        "adelantar": ["scoreboard players set #falta %s 15" % puntos, aviso("15 segundos")],
        "borrar": ["scoreboard players set #borrados %s 0" % puntos, "execute store result score #borrados %s run kill @e[type=minecraft:item]" % puntos,
                   decir("@a", {"text": "Se borraron los ítems del piso: ", "color": "gold"}, {"score": {"name": "#borrados", "objective": puntos}, "color": "green"}),
                   "scoreboard players set #falta %s %d" % (puntos, cada)],
    }, {"load": "cargar"}, "Limpieza de los ítems del piso")
    for nombre in ("posponer", "limpiar"):
        poner_comando(sid, nombre, {"executes": [{"command": "trigger " + nombre, "silent": True, "as_console": False}]})


def sacar_limpieza(sid):
    borrar(carpeta_paquete(sid, "gestor-limpieza"))
    for nombre in ("posponer", "limpiar"):
        borrar(archivo_comando(sid, nombre))
    rcon_varios(sid, ["schedule clear limpieza:segundo"] + ["scoreboard objectives remove " + o for o in ("posponer", "limpiar", "gestor.limpieza")])


COMANDOS_TPA = ("tpa", "tpaceptar", "tpaccept")


def poner_tpa(sid):
    """/tpa pide ir adonde está otro jugador, que lo acepta con /tpaceptar. Cada pedido vence al minuto."""
    def decir(quien, *partes):
        return "tellraw %s %s" % (quien, json.dumps(["", *partes], ensure_ascii=False))

    oro = lambda texto: {"text": texto, "color": "gold"}
    nombre = lambda quien: {"selector": quien, "color": "green"}
    boton = {"text": "[Aceptar]", "color": "green", "click_event": {"action": "run_command", "command": "/tpaceptar"},
             "clickEvent": {"action": "run_command", "value": "/tpaceptar"}}
    olvidar = ["scoreboard players reset @s tpa.tiempo", "scoreboard players reset @s tpa.destino"]
    escribir_paquete(sid, "gestor-tpa", "tpa", {"activo": True}, {
        "cargar": ["scoreboard objectives add tpa.%s dummy" % o for o in ("id", "destino", "tiempo")] + ["schedule function tpa:segundo 1s replace"],
        "segundo": ["schedule function tpa:segundo 1s replace",
                    "execute as @a unless score @s tpa.id matches 1.. run function tpa:numerar",
                    "scoreboard players remove @a[scores={tpa.tiempo=1..}] tpa.tiempo 1",
                    "execute as @a[scores={tpa.tiempo=0}] run function tpa:vencer"],
        "numerar": ["scoreboard players add #ultimo tpa.id 1", "scoreboard players operation @s tpa.id = #ultimo tpa.id"],
        "vencer": olvidar + [decir("@s", {"text": "Tu pedido para ir con otro jugador venció.", "color": "gray"})],
        "pedir": ["scoreboard players operation #destino tpa.id = @s tpa.destino", "scoreboard players set #hay tpa.id 0", "tag @s add tpa.pide",
                  "execute as @a[tag=!tpa.pide] if score @s tpa.id = #destino tpa.id run scoreboard players set #hay tpa.id 1",
                  "execute if score #hay tpa.id matches 1 run function tpa:avisar",
                  "execute if score #hay tpa.id matches 0 run function tpa:nadie", "tag @s remove tpa.pide"],
        "nadie": olvidar + [decir("@s", {"text": "Elegí a otro jugador que esté conectado.", "color": "gray"})],
        "avisar": ["scoreboard players set @s tpa.tiempo 60",
                   "execute as @a if score @s tpa.id = #destino tpa.id run " + decir(
                       "@s", nombre("@a[tag=tpa.pide]"), oro(" quiere venir adonde estás. "), boton, {"text": " o escribí /tpaceptar", "color": "gray"}),
                   decir("@s", oro("Pedido enviado. Tiene un minuto para aceptar."))],
        "aceptar": ["scoreboard players operation #yo tpa.id = @s tpa.id", "scoreboard players set #vino tpa.id 0", "tag @s add tpa.destino",
                    "execute as @a[scores={tpa.tiempo=1..}] if score @s tpa.destino = #yo tpa.id run function tpa:ir",
                    "execute if score #vino tpa.id matches 0 run " + decir("@s", {"text": "No tenés pedidos para aceptar.", "color": "gray"}),
                    "tag @s remove tpa.destino"],
        "ir": olvidar + ["scoreboard players set #vino tpa.id 1", decir("@a[tag=tpa.destino]", nombre("@s"), oro(" está con vos.")),
                         "tp @s @a[tag=tpa.destino,limit=1]"],
    }, {"load": "cargar"}, "Ir adonde está otro jugador")
    # El jugador no gana permisos: solo estas órdenes corren con el nivel que necesitan.
    orden = lambda comando: {"command": comando, "silent": True, "as_console": False, "op_level": 2}
    poner_comando(sid, "tpa", {"arguments": [{"id": "jugador", "type": "minecraft:entity player", "executes": [
        orden("scoreboard players operation @s tpa.destino = ${jugador} tpa.id"), orden("function tpa:pedir")]}]})
    for otro in COMANDOS_TPA[1:]:
        poner_comando(sid, otro, {"executes": [orden("function tpa:aceptar")]})


def sacar_tpa(sid):
    borrar(carpeta_paquete(sid, "gestor-tpa"))
    for nombre in COMANDOS_TPA:
        borrar(archivo_comando(sid, nombre))
    rcon_varios(sid, ["schedule clear tpa:segundo"] + ["scoreboard objectives remove tpa." + o for o in ("id", "destino", "tiempo")])


def archivo_waypoints(sid):
    return ruta(sid, "data", "config", "melius-commands", "modifiers", "gestor-waypoints.json")


def poner_waypoints(sid):
    """Al tocar un waypoint, Xaero manda `/tp @s x y z`. Sin ser operador no se puede usar /tp ni escribir @s: acá pasa solo
    esa forma. Para los de otra dimensión usa /execute, que no se abre porque sirve para actuar en nombre de otros."""
    admin = {"type": "operator", "operator": 2}
    texto = "brigadier:string greedy"
    ir = lambda destino: [{"command": "teleport @s " + destino, "silent": True, "as_console": False, "op_level": 2}]
    ayuda = {"command": "tellraw @s " + json.dumps({"text": "Solo podés moverte vos, y a coordenadas: /ir x y z.",
                                                    "color": "gray"}, ensure_ascii=False), "as_console": False, "op_level": 2}
    destinos = [{"id": "lugar", "type": "minecraft:vec3", "executes": ir("${lugar}"),
                 "arguments": [{"id": "mirada", "type": "minecraft:rotation", "executes": ir("${lugar} ${mirada}")}]},
                {"id": "otro", "type": texto, "executes": [ayuda]}]
    poner_comando(sid, "ir", {"literals": [{"id": "@s", "arguments": destinos}], "arguments": destinos})
    # Corre sin nivel propio: lo que se haya escrito solo puede llegar a /ir.
    poner_comando(sid, "teleport", {"arguments": [{"id": "gestor", "type": texto, "require": {"type": "negate", "value": admin},
                                                   "executes": [{"command": "ir ${gestor}", "as_console": False}]}]})
    archivo = archivo_waypoints(sid)
    os.makedirs(os.path.dirname(archivo), exist_ok=True)
    escribir(archivo, json.dumps([
        # Se suma al permiso original: si se reemplaza, las funciones que usan /tp dejan de cargar.
        {"type": "node:strict", "paths": ["tp", "teleport"],
         "requirement_modifier": {"type": "requirement:or", "predicate": {"type": "operator", "operator": 0}}},
        {"type": "node:regex", "regexes": [r"teleport\.(destination|targets)(\..+)?"],
         "execution_modifiers": [{"type": "predicate:add", "predicate": admin, "failure": [ayuda]}]}]))


def sacar_waypoints(sid):
    for archivo in (archivo_waypoints(sid), archivo_comando(sid, "ir"), archivo_comando(sid, "teleport")):
        borrar(archivo)


def tiene_melius(sid):
    carpeta = ruta(sid, "data", "mods")
    return os.path.isdir(carpeta) and any(n.lower().startswith("melius-commands") and n.endswith(".jar") for n in os.listdir(carpeta))


def reglas_guardar(d):
    sid = d["id"]
    antes = reglas(d)["reglas"]
    cambios = {n: v for n, v in d["cambios"].items() if n in antes}
    dormir, limpieza = d["dormir"], d.get("limpieza")
    recargar = False
    regla = next((n for n in ("players_sleeping_percentage", "playersSleepingPercentage") if n in antes), None)
    if dormir and not regla:
        raise Falla("Esta versión de Minecraft no permite elegir cuántos duermen.")
    if dormir:
        if dormir["tipo"] == "porcentaje":
            cambios[regla] = str(dormir["cuantos"])
            recargar = os.path.isdir(carpeta_paquete(sid, "gestor-dormir"))
            borrar(carpeta_paquete(sid, "gestor-dormir"))
        else:
            poner_dormir(sid, dormir, regla)
            recargar = True
    if limpieza and limpieza["activo"]:
        poner_limpieza(sid, limpieza["horas"], tiene_melius(sid))
        recargar = True
    elif limpieza and opciones_paquete(sid, "gestor-limpieza"):
        sacar_limpieza(sid)
        recargar = True
    if d.get("tpa"):
        poner_tpa(sid) if d["tpa"]["activo"] else sacar_tpa(sid)
        recargar = True
    if d.get("waypoints"):
        poner_waypoints(sid) if d["waypoints"]["activo"] else sacar_waypoints(sid)
        recargar = True
    if recargar:
        rcon(sid, "reload", timeout=60)
    if cambios:
        rcon_varios(sid, ["gamerule %s %s" % c for c in cambios.items()])
    ahora = reglas(d)
    return dict(ahora, fallaron=[n for n in d["cambios"] if ahora["reglas"].get(n) != d["cambios"][n]])


# ---------------------------------------------------------------- reinicios programados

ANTES_DE_REINICIAR = ((300, "5 minutos"), (60, "1 minuto"), (30, "30 segundos"), (10, "10 segundos"))
LARGAS = "backup_crear|backup_restaurar|mundo_importar|pack_aplicar|mods_agregar|mods_bajar|limpiar|prender|apagar|reglas_guardar"


def copiar_programado():
    """La tarea usa su propia copia del ayudante: el nombre de las otras cambia con cada versión del gestor."""
    copia = ruta(".gestor", "programado.py")
    if os.path.realpath(__file__) == copia:
        return
    with open(__file__, encoding="utf-8") as f:
        codigo = f.read()
    os.makedirs(os.path.dirname(copia), exist_ok=True)
    escribir(copia, codigo)


def en_el_sistema(hora):
    """De una hora de Argentina (UTC-3 todo el año) al minuto y la hora de la VM en que empiezan los avisos."""
    h, m = map(int, hora.split(":"))
    t = time.localtime(calendar.timegm((2026, 1, 2, h, m, 0)) + 3 * 3600 - ANTES_DE_REINICIAR[0][0])
    return "%d %d" % (t.tm_min, t.tm_hour)


def programar(sid, horas):
    marca = "# gestor-minecraft " + ruta(sid)
    lineas = [l for l in correr(["crontab", "-l"]).stdout.splitlines() if not l.endswith(marca)]
    datos = base64.b64encode(json.dumps({"id": sid}).encode()).decode()
    orden = "PYTHONUTF8=1 python3 %s %s reinicio_programado %s > %s 2>&1" % (
        shlex.quote(ruta(".gestor", "programado.py")), shlex.quote(RAIZ), datos, shlex.quote(ruta(".gestor", "reinicio-%s.log" % sid)))
    lineas += ["%s * * * %s %s" % (en_el_sistema(h), orden, marca) for h in horas]
    r = correr(["crontab", "-"], input="".join(l + "\n" for l in lineas))
    if r.returncode != 0:
        raise Falla("La VM no aceptó la tarea programada.")


def reinicios(d):
    return {"horas": leer_json(ruta(d["id"], "reinicios.json"), [])}


def reinicios_guardar(d):
    sid = d["id"]
    if not os.path.isfile(ruta(sid, "compose.json")):
        raise Falla("Primero elegí la versión en Ajustes.")
    copiar_programado()
    programar(sid, d["horas"])
    escribir(ruta(sid, "reinicios.json"), json.dumps(d["horas"]))
    return reinicios(d)


def esperar_tareas():
    """Un reinicio en medio de un backup o de una instalación los rompería. Espera hasta media hora."""
    for _ in range(180):
        if correr(["pgrep", "-f", r"ayudante-[0-9a-f]+\.py \S+ (%s) " % LARGAS]).returncode != 0:
            return
        time.sleep(10)
    raise Falla("El gestor está haciendo otra tarea: esta vez no se reinicia.")


def reinicio_programado(d):
    sid = d["id"]
    if not corriendo(sid):
        return "El servidor está apagado."
    esperar_tareas()
    fin = time.time() + ANTES_DE_REINICIAR[0][0]
    for falta, texto in ANTES_DE_REINICIAR:
        time.sleep(max(0, fin - falta - time.time()))
        rcon(sid, "tellraw @a " + json.dumps({"text": "El servidor se reinicia en %s." % texto, "color": "gold"}))
    time.sleep(max(0, fin - time.time()))
    esperar_tareas()
    # Pudieron apagarlo durante los avisos.
    if not corriendo(sid):
        return "El servidor está apagado."
    prender({"id": sid})
    return "Reiniciado."


# ---------------------------------------------------------------- mods

def campo(texto, clave):
    m = re.search(r'^\s*%s\s*=\s*(?:"([^"\n]*)"|\'([^\'\n]*)\')' % clave, texto, re.M)
    return (m.group(1) or m.group(2) or "") if m else ""


def info_mod(archivo):
    """Lee id, nombre, versión y cargador de un .jar (ruta u objeto de archivo)."""
    info = {"id": "", "titulo": "", "version": "", "cargador": "desconocido", "solo_cliente": False}
    try:
        with zipfile.ZipFile(archivo) as z:
            nombres = set(z.namelist())

            def leer(n):
                return z.read(n).decode("utf-8", "replace")

            toml = next((n for n in ("META-INF/mods.toml", "META-INF/neoforge.mods.toml") if n in nombres), None)
            if toml:
                texto = leer(toml)
                bloque = texto.split("[[mods]]", 1)[-1].split("[[dependencies", 1)[0]
                info.update(id=campo(bloque, "modId"), titulo=campo(bloque, "displayName"),
                            version=campo(bloque, "version"),
                            cargador="neoforge" if "neoforge" in toml else "forge",
                            solo_cliente=bool(re.search(r"^\s*clientSideOnly\s*=\s*true", texto, re.M)))
                if "${" in info["version"]:
                    m = None
                    if "META-INF/MANIFEST.MF" in nombres:
                        m = re.search(r"^Implementation-Version:\s*(.+)$", leer("META-INF/MANIFEST.MF"), re.M)
                    info["version"] = m.group(1).strip() if m else ""
            elif "mcmod.info" in nombres:
                info["cargador"] = "forge"
                datos = json.loads(leer("mcmod.info"), strict=False)
                lista = datos.get("modList", []) if isinstance(datos, dict) else datos
                if lista:
                    info.update(id=str(lista[0].get("modid", "")), titulo=str(lista[0].get("name", "")),
                                version=str(lista[0].get("version", "")))
            elif "fabric.mod.json" in nombres or "quilt.mod.json" in nombres:
                info["cargador"] = "fabric"
                if "fabric.mod.json" in nombres:
                    datos = json.loads(leer("fabric.mod.json"), strict=False)
                    info.update(id=str(datos.get("id", "")), titulo=str(datos.get("name", "")),
                                version=str(datos.get("version", "")), solo_cliente=datos.get("environment") == "client")
    except zipfile.BadZipFile:
        info["cargador"] = "roto"
    except (ValueError, KeyError, AttributeError, TypeError):
        pass
    if info["id"].lower() in SOLO_CLIENTE:
        info["solo_cliente"] = True
    return info


def cargadores_ajenos(tipo):
    return {"roto", "forge", "neoforge", "fabric"} - {tipo}


def hash_de(archivo, tipo="sha1"):
    h = hashlib.new(tipo)
    with open(archivo, "rb") as f:
        for bloque in iter(lambda: f.read(1 << 20), b""):
            h.update(bloque)
    return h.hexdigest()


def es_mod(n):
    return n.lower().endswith((".jar", ".jar.disabled"))


def mods(d):
    carpeta = ruta(d["id"], "data", "mods")
    if not os.path.isdir(carpeta):
        return []
    lista = []
    for n in sorted(os.listdir(carpeta), key=str.lower):
        completa = os.path.join(carpeta, n)
        if es_mod(n) and os.path.isfile(completa):
            lista.append(dict(info_mod(completa), archivo=n, activo=n.lower().endswith(".jar"),
                              tamano=os.path.getsize(completa)))
            if d.get("huellas"):
                lista[-1]["sha1"] = hash_de(completa)
    return lista


def mods_activar(d):
    carpeta = ruta(d["id"], "data", "mods")
    for n in d["archivos"]:
        if not es_mod(nombre_simple(n)):
            raise Falla("Eso no es un mod.")
        base = n[:-len(".disabled")] if n.lower().endswith(".disabled") else n
        destino = base if d["activo"] else base + ".disabled"
        if n != destino:
            if os.path.lexists(os.path.join(carpeta, destino)):
                raise Falla("Ya existe %s. Revisá las dos versiones antes de cambiarlo." % destino)
            os.replace(os.path.join(carpeta, n), os.path.join(carpeta, destino))
    return True


def mods_borrar(d):
    for n in d["archivos"]:
        if not es_mod(nombre_simple(n)):
            raise Falla("Eso no es un mod.")
        os.remove(ruta(d["id"], "data", "mods", n))
    return True


def mods_empaquetar(d):
    """Arma un .zip con los mods activos para que cada jugador los copie en su PC."""
    activos = [m["archivo"] for m in mods(d) if m["activo"] and m["id"] not in d["sin"]]
    if not activos:
        raise Falla("No hay mods activos para descargar.")
    carpeta = ruta(".subidas", nombre_simple(d["subida"]))
    os.makedirs(carpeta, exist_ok=True)
    final = os.path.join(carpeta, "mods.zip")
    # Los .jar ya vienen comprimidos.
    with zipfile.ZipFile(final, "w", zipfile.ZIP_STORED) as z:
        for n in activos:
            z.write(ruta(d["id"], "data", "mods", n), "mods/" + n)
        z.writestr("LEEME.txt", d["leeme"].replace("\n", "\r\n").encode("utf-8-sig"))
    return {"ruta": final, "tamano": os.path.getsize(final)}


def mods_agregar(d):
    origen = ruta(".subidas", nombre_simple(d["subida"]))
    destino = ruta(d["id"], "data", "mods")
    os.makedirs(destino, exist_ok=True)
    actuales = [m for m in mods(d) if m["activo"] and m["id"]]
    agregados, reemplazados, rechazados = [], [], []
    ajenos = cargadores_ajenos(d.get("tipo", "forge"))
    for n in sorted(os.listdir(origen)):
        nuevo = info_mod(os.path.join(origen, n))
        if not n.lower().endswith(".jar") or nuevo["cargador"] in ajenos:
            rechazados.append({"archivo": n, "cargador": nuevo["cargador"]})
            continue
        # No arranca con dos versiones del mismo mod: la anterior queda desactivada.
        for viejo in actuales:
            if viejo["id"] == nuevo["id"] and viejo["archivo"] != n:
                mods_activar({"id": d["id"], "archivos": [viejo["archivo"]], "activo": False})
                reemplazados.append(viejo["archivo"])
        actuales = [m for m in actuales if m["archivo"] != n and m["id"] != nuevo["id"]]
        shutil.move(os.path.join(origen, n), os.path.join(destino, n))
        borrar(os.path.join(destino, n + ".disabled"))
        if nuevo["id"]:
            actuales.append(dict(nuevo, archivo=n))
        agregados.append(n)
    shutil.rmtree(origen, ignore_errors=True)
    return {"agregados": agregados, "reemplazados": reemplazados, "rechazados": rechazados}


def mods_bajar(d):
    carpeta = ruta(".subidas", nombre_simple(d["subida"]))
    os.makedirs(carpeta, exist_ok=True)
    try:
        for i, a in enumerate(d["archivos"], 1):
            avance("Bajando mods (%d de %d)" % (i, len(d["archivos"])), 100 * (i - 1) // len(d["archivos"]))
            url = urllib.parse.urlparse(a["url"])
            if url.scheme != "https" or url.hostname != "cdn.modrinth.com":
                raise Falla("Modrinth apunta a un sitio no permitido.")
            bajar_verificado(a, os.path.join(carpeta, nombre_simple(a["destino"])))
        return mods_agregar(d)
    finally:
        shutil.rmtree(carpeta, ignore_errors=True)


# ---------------------------------------------------------------- modpacks

def archivo_subido(d):
    carpeta = ruta(".subidas", nombre_simple(d["subida"]))
    archivos = os.listdir(carpeta) if os.path.isdir(carpeta) else []
    if len(archivos) != 1:
        raise Falla("No encuentro el archivo subido. Volvé a cargarlo.")
    return os.path.join(carpeta, archivos[0])


def abrir_zip(r):
    try:
        return zipfile.ZipFile(r)
    except zipfile.BadZipFile:
        raise Falla("El archivo no es un .zip válido o llegó incompleto.")


def limpio(n):
    n = n.replace("\\", "/")
    partes = [p for p in n.split("/") if p not in ("", ".")]
    if ".." in partes or n.startswith("/") or re.match(r"^[A-Za-z]:", n):
        raise Falla("El archivo trae rutas peligrosas; no lo instalo.")
    return "/".join(partes)


def entradas(z):
    return {limpio(i.filename): i for i in z.infolist() if not i.is_dir() and not i.filename.endswith("\\")}


def raiz_pack(nombres):
    """Carpeta del zip que contiene mods/, aunque venga adentro de otra."""
    hallazgos = (re.match(r"^((?:[^/]+/){0,3}?)mods/[^/]+\.jar$", n) for n in nombres)
    candidatas = {m.group(1) for m in hallazgos if m}
    return min(candidatas, key=lambda c: c.count("/")) if candidatas else None


def se_copia(rel):
    if "/" not in rel:
        return rel == "server-icon.png"
    primera = rel.split("/")[0].lower()
    return not (primera in CARPETAS_IGNORADAS or primera.startswith("."))


def leer_pack(z, tipo="forge"):
    """Traduce cualquier formato de modpack a {copiar: {destino: entrada}, bajar: [...]}."""
    arch = entradas(z)
    p = {"formato": "", "nombre": "", "minecraft": "", "forge": "", "copiar": {}, "bajar": [], "sin_bajar": 0}

    def capas(prefijos):
        for pre in prefijos:
            for n in arch:
                if n.startswith(pre) and se_copia(n[len(pre):]):
                    p["copiar"][n[len(pre):]] = arch[n]

    if "modrinth.index.json" in arch:
        idx = json.loads(z.read(arch["modrinth.index.json"]).decode("utf-8"))
        deps = idx.get("dependencies", {})
        clave = "fabric-loader" if tipo == "fabric" else "forge"
        if clave not in deps:
            otro = next((k for k in deps if k != "minecraft"), "otro cargador")
            raise Falla("Este modpack es para %s y este modo usa %s." % (otro.replace("-loader", ""), tipo.capitalize()))
        p.update(formato="Modrinth", nombre=idx.get("name", ""), minecraft=deps.get("minecraft", ""),
                 forge=deps.get("forge", ""))
        for f in idx.get("files", []):
            if f.get("env", {}).get("server") == "unsupported":
                continue
            destino = limpio(f["path"])
            url = next((u for u in f["downloads"] if urllib.parse.urlparse(u).scheme == "https"
                        and urllib.parse.urlparse(u).hostname in HOSTS_MRPACK), None)
            if not url:
                raise Falla("El modpack pide bajar un archivo de un sitio no permitido: " + destino)
            if se_copia(destino):
                p["bajar"].append({"destino": destino, "url": url, "sha512": f["hashes"]["sha512"]})
        capas(["overrides/", "server-overrides/"])
        return p

    if "manifest.json" in arch:
        m = json.loads(z.read(arch["manifest.json"]).decode("utf-8-sig"))
        if m.get("manifestType") == "minecraftModpack":
            mc = m.get("minecraft", {})
            cargador = next((l["id"] for l in mc.get("modLoaders", [])), "")
            if not cargador.startswith(tipo + "-"):
                raise Falla("Este modpack es para %s y este modo usa %s." % (cargador or "otro cargador", tipo.capitalize()))
            p.update(formato="CurseForge", nombre=m.get("name", ""), minecraft=mc.get("version", ""),
                     forge=cargador[len("forge-"):] if tipo == "forge" else "")
            capas([m.get("overrides", "overrides").strip("/") + "/"])
            p["sin_bajar"] = len(m.get("files", []))
            return p

    pre = raiz_pack(arch)
    if pre is not None:
        p["formato"] = "Paquete con carpeta mods"
        p["nombre"] = pre.rstrip("/").split("/")[-1]
        capas([pre])
        for n in arch:
            v = re.search(r"forge-(\d+\.\d+(?:\.\d+)?)-(\d+(?:\.\d+)+)", n)
            if v and "/mods/" not in "/" + n:
                p.update(minecraft=v.group(1), forge=v.group(2))
                break
        return p

    sueltos = [n for n in arch if n.lower().endswith(".jar")]
    if not sueltos:
        raise Falla("No encontré mods adentro del archivo.")
    p["formato"] = "Mods sueltos"
    p["copiar"] = {"mods/" + n.split("/")[-1]: arch[n] for n in sueltos}
    return p


def es_jar_de_mod(n):
    return bool(re.match(r"^mods/[^/]+\.jar$", n, re.I))


def pack_analizar(d):
    tipo = d.get("tipo", "forge")
    with abrir_zip(archivo_subido(d)) as z:
        p = leer_pack(z, tipo)
        jars = [n for n in p["copiar"] if es_jar_de_mod(n)]
        otros, cliente = [], []
        for n in jars:
            i = info_mod(io.BytesIO(z.read(p["copiar"][n])))
            if i["cargador"] in cargadores_ajenos(tipo):
                otros.append(n.split("/")[-1])
            elif i["solo_cliente"]:
                cliente.append(n.split("/")[-1])
    carpetas = sorted({n.split("/")[0] for n in p["copiar"] if "/" in n} - {"mods"})
    return {"formato": p["formato"], "nombre": p["nombre"], "minecraft": p["minecraft"], "forge": p["forge"],
            "mods": len(jars) + sum(es_jar_de_mod(b["destino"]) for b in p["bajar"]),
            "carpetas": carpetas, "otro_cargador": otros, "solo_cliente": cliente, "sin_bajar": p["sin_bajar"]}


def bajar_verificado(item, destino):
    pedido = urllib.request.Request(urllib.parse.quote(item["url"], safe="%/:=&?~#+!$,;'@()*[]"),
                                    headers={"User-Agent": "gestor-minecraft"})
    h = hashlib.sha512()
    with urllib.request.urlopen(pedido, timeout=60) as r, open(destino, "wb") as f:
        for bloque in iter(lambda: r.read(1 << 18), b""):
            h.update(bloque)
            f.write(bloque)
    if h.hexdigest() != item["sha512"]:
        raise Falla("Llegó dañado " + item["destino"] + ". Probá de nuevo.")


def pack_aplicar(d):
    sid = d["id"]
    exigir_apagado(sid)
    origen = archivo_subido(d)
    armado = ruta(sid, ".armado")
    shutil.rmtree(armado, ignore_errors=True)
    data = ruta(sid, "data")
    mundo = os.path.basename(carpeta_mundo(sid))
    os.makedirs(data, exist_ok=True)
    try:
        # Se arma todo aparte y recién al final se cambia: si algo falla, el servidor queda como estaba.
        with abrir_zip(origen) as z:
            p = leer_pack(z, d.get("tipo", "forge"))
            if p["sin_bajar"]:
                raise Falla("Ese .zip de CurseForge no trae los mods adentro.")
            p["copiar"] = {n: e for n, e in p["copiar"].items() if n.split("/")[0] != mundo}
            p["bajar"] = [b for b in p["bajar"] if b["destino"].split("/")[0] != mundo]
            if not p["copiar"] and not p["bajar"]:
                raise Falla("El modpack no trae archivos para instalar en el servidor.")
            for i, (rel, entrada) in enumerate(p["copiar"].items()):
                destino = os.path.join(armado, rel)
                os.makedirs(os.path.dirname(destino), exist_ok=True)
                with z.open(entrada) as f, open(destino, "wb") as g:
                    shutil.copyfileobj(f, g)
                if i % 50 == 0:
                    avance("Acomodando archivos", 40 * i // max(1, len(p["copiar"])))
        for b in p["bajar"]:
            os.makedirs(os.path.dirname(os.path.join(armado, b["destino"])), exist_ok=True)
        with concurrent.futures.ThreadPoolExecutor(6) as ex:
            pedidos = [ex.submit(bajar_verificado, b, os.path.join(armado, b["destino"])) for b in p["bajar"]]
            for i, f in enumerate(concurrent.futures.as_completed(pedidos), 1):
                f.result()
                avance("Bajando mods (%d de %d)" % (i, len(pedidos)), 40 + 40 * i // len(pedidos))

        if tiene_contenido(sid):
            avance("Haciendo un backup antes de cambiar nada", 85)
            backup_crear({"id": sid, "tipo": "completo", "nombre": "antes-del-modpack"})
        avance("Instalando", 95)
        if d["reemplazar"]:
            for n in os.listdir(armado):
                if os.path.isdir(os.path.join(armado, n)):
                    shutil.rmtree(os.path.join(data, n), ignore_errors=True)
            shutil.rmtree(os.path.join(data, "mods"), ignore_errors=True)
        for carpeta, _, archivos in os.walk(armado):
            rel = os.path.relpath(carpeta, armado)
            destino = ruta(sid, "data", rel)
            os.makedirs(destino, exist_ok=True)
            for a in archivos:
                os.replace(os.path.join(carpeta, a), os.path.join(destino, a))
                if rel == "mods":
                    borrar(os.path.join(destino, a + ".disabled"))
        shutil.rmtree(os.path.dirname(origen), ignore_errors=True)
        return {"minecraft": p["minecraft"], "forge": p["forge"], "mods": len(mods(d))}
    finally:
        shutil.rmtree(armado, ignore_errors=True)


# ---------------------------------------------------------------- mundo y backups

def carpeta_mundo(sid):
    nombre = "world"
    try:
        with open(ruta(sid, "data", "server.properties"), encoding="utf-8") as f:
            m = re.search(r"^level-name=(.+)$", f.read(), re.M)
            if m:
                nombre = m.group(1).strip()
    except FileNotFoundError:
        pass
    return ruta(sid, "data", nombre_simple(nombre))


def tiene_contenido(sid):
    data = ruta(sid, "data")
    return os.path.isdir(data) and any(n not in FUERA_DEL_COMPLETO for n in os.listdir(data))


def comprobar_parte(r):
    if os.path.islink(r) or not (os.path.isfile(r) or os.path.isdir(r)):
        raise Falla("No puedo respaldar enlaces ni archivos especiales: " + os.path.basename(r))
    if os.path.isdir(r):
        with os.scandir(r) as entradas:
            for entrada in entradas:
                if not entrada.is_file(follow_symlinks=False):
                    comprobar_parte(entrada.path)


def backup_crear(d):
    sid, tipo = d["id"], d["tipo"]
    data = ruta(sid, "data")
    if tipo == "completo":
        partes = [n for n in sorted(os.listdir(data)) if n not in FUERA_DEL_COMPLETO] if os.path.isdir(data) else []
    else:
        mundo = os.path.basename(carpeta_mundo(sid))
        partes = [n for n in [mundo] + DEL_MUNDO if os.path.exists(os.path.join(data, n))]
        if mundo not in partes:
            raise Falla("Todavía no hay un mundo para guardar.")
    if not partes:
        raise Falla("Todavía no hay nada para guardar.")
    for n in partes:
        comprobar_parte(os.path.join(data, n))
    carpeta = ruta("backups", sid)
    os.makedirs(carpeta, exist_ok=True)
    etiqueta = re.sub(r"[^\w-]+", "-", d.get("nombre") or tipo).strip("-")[:40] or tipo
    base = "%s_%s" % (time.strftime("%Y%m%d-%H%M%S", time.gmtime()), etiqueta)
    archivo = base + ".tar.gz"
    i = 1
    while os.path.lexists(os.path.join(carpeta, archivo)):
        i += 1
        archivo = "%s-%d.tar.gz" % (base, i)
    final = os.path.join(carpeta, archivo)
    prendido = corriendo(sid)
    listo = False
    try:
        if prendido:
            avance("Pausando el guardado del mundo")
            if rcon(sid, "save-off").returncode != 0 or rcon(sid, "save-all flush", timeout=120).returncode != 0:
                raise Falla("No pude guardar el mundo. Esperá a que termine de arrancar y probá de nuevo.")
        avance("Comprimiendo")
        r = correr(["tar", "--hard-dereference", "-I", "gzip -1", "-cf", final + ".parcial", "-C", data, "--"] + partes, 3600)
        # Con el servidor prendido, 1 es que algún archivo cambió mientras se leía: el mundo está pausado y el backup sirve.
        if r.returncode not in ((0, 1) if prendido else (0,)):
            raise Falla("No se pudo comprimir: " + (r.stderr.strip().splitlines() or ["error desconocido"])[-1])
        escribir(final + ".json", json.dumps({"tipo": tipo, "partes": partes, "nombre": d.get("nombre") or "",
                                              "config": leer_json(ruta(sid, "gestor.json"))}, ensure_ascii=False))
        os.replace(final + ".parcial", final)
        listo = True
    finally:
        try:
            if prendido and rcon(sid, "save-on").returncode != 0 and listo:
                raise Falla("No pude reactivar el guardado. Mandá save-on desde la consola.")
        finally:
            if os.path.exists(final + ".parcial"):
                os.remove(final + ".parcial")
    return {"archivo": archivo}


def backups(d):
    carpeta = ruta("backups", d["id"])
    lista = []
    for n in sorted(os.listdir(carpeta), reverse=True) if os.path.isdir(carpeta) else []:
        if n.endswith(".tar.gz"):
            meta = leer_json(os.path.join(carpeta, n + ".json"), {})
            st = os.stat(os.path.join(carpeta, n))
            lista.append({"archivo": n, "tamano": st.st_size, "fecha": int(st.st_mtime * 1000),
                          "tipo": meta.get("tipo", ""), "nombre": meta.get("nombre", ""),
                          "version": (meta.get("config") or {}).get("minecraft", "")})
    return lista


def ruta_backup(d):
    if not nombre_simple(d["archivo"]).endswith(".tar.gz"):
        raise Falla("Eso no es un backup.")
    r = ruta("backups", d["id"], d["archivo"])
    if not os.path.isfile(r):
        raise Falla("Ese backup ya no existe.")
    return r


def backup_ruta(d):
    r = ruta_backup(d)
    return {"ruta": r, "tamano": os.path.getsize(r)}


def backup_borrar(d):
    r = ruta_backup(d)
    os.remove(r)
    if os.path.exists(r + ".json"):
        os.remove(r + ".json")
    return True


def cambiar_por(sid, nuevo, partes_viejas):
    """Reemplaza en data/ las partes viejas por lo que hay en `nuevo`."""
    data = ruta(sid, "data")
    for n in set(partes_viejas) | set(os.listdir(nuevo)):
        r = os.path.join(data, n)
        if os.path.isdir(r):
            shutil.rmtree(r)
        elif os.path.exists(r):
            os.remove(r)
    for n in os.listdir(nuevo):
        os.replace(os.path.join(nuevo, n), os.path.join(data, n))


def backup_restaurar(d):
    sid = d["id"]
    exigir_apagado(sid)
    origen = ruta_backup(d)
    meta = leer_json(origen + ".json", {"tipo": "mundo"})
    os.makedirs(ruta(sid, "data"), exist_ok=True)
    armado = ruta(sid, ".armado")
    shutil.rmtree(armado, ignore_errors=True)
    os.makedirs(armado)
    try:
        avance("Descomprimiendo")
        try:
            with gzip.open(origen, "rb") as gz, tarfile.open(fileobj=gz, mode="r|") as tar:
                for entrada in tar:
                    nombre = limpio(entrada.name)
                    if not (entrada.isdir() or entrada.isfile()) or not nombre:
                        raise Falla("El backup contiene enlaces o archivos no admitidos.")
                    destino = os.path.join(armado, nombre)
                    if entrada.isdir():
                        os.makedirs(destino, exist_ok=True)
                    else:
                        os.makedirs(os.path.dirname(destino), exist_ok=True)
                        with tar.extractfile(entrada) as f, open(destino, "xb") as g:
                            shutil.copyfileobj(f, g)
                        os.chmod(destino, entrada.mode & 0o777)
                        os.utime(destino, (entrada.mtime, entrada.mtime))
                # Verifica el final del gzip aunque tar haya terminado antes.
                while gz.read(1 << 20):
                    pass
        except (tarfile.TarError, gzip.BadGzipFile, zlib.error, EOFError):
            raise Falla("El backup está dañado; no cambié nada.")
        partes = set(os.listdir(armado))
        if meta.get("tipo") not in ("mundo", "completo") or not partes or partes != set(meta.get("partes", partes)):
            raise Falla("El backup está incompleto. No cambié nada.")
        if meta["tipo"] == "mundo":
            mundo = os.path.basename(carpeta_mundo(sid))
            if partes - set(DEL_MUNDO) != {mundo} or not os.path.isdir(os.path.join(armado, mundo)):
                raise Falla("Este backup no corresponde al mundo del servidor.")
        if tiene_contenido(sid):
            avance("Guardando cómo está ahora, por las dudas")
            backup_crear({"id": sid, "tipo": meta["tipo"] if os.path.isdir(carpeta_mundo(sid)) else "completo",
                          "nombre": "antes-de-restaurar"})
        avance("Restaurando")
        viejas = DEL_MUNDO
        if meta["tipo"] == "completo":
            viejas = [n for n in os.listdir(ruta(sid, "data")) if n not in FUERA_DEL_COMPLETO]
        cambiar_por(sid, armado, viejas)
        # Sin este archivo la imagen de Docker vuelve a comprobar e instalar Forge.
        if meta["tipo"] == "completo" and os.path.exists(ruta(sid, "data", ".forge-manifest.json")):
            os.remove(ruta(sid, "data", ".forge-manifest.json"))
    finally:
        shutil.rmtree(armado, ignore_errors=True)
    return {"config": meta.get("config") if meta["tipo"] == "completo" else None}


def mundo_importar(d):
    sid = d["id"]
    exigir_apagado(sid)
    origen = archivo_subido(d)
    armado = ruta(sid, ".armado")
    shutil.rmtree(armado, ignore_errors=True)
    os.makedirs(ruta(sid, "data"), exist_ok=True)
    mundo = os.path.basename(carpeta_mundo(sid))
    try:
        with abrir_zip(origen) as z:
            arch = entradas(z)
            niveles = [n for n in arch if n.split("/")[-1] == "level.dat"]
            if not niveles:
                raise Falla("Ese .zip no tiene un mundo de Minecraft (falta level.dat).")
            pre = min(niveles, key=lambda n: n.count("/"))[:-len("level.dat")]
            avance("Acomodando el mundo")
            for n, entrada in arch.items():
                if n.startswith(pre) and n != pre + "session.lock":
                    destino = os.path.join(armado, mundo, n[len(pre):])
                    os.makedirs(os.path.dirname(destino), exist_ok=True)
                    with z.open(entrada) as f, open(destino, "wb") as g:
                        shutil.copyfileobj(f, g)
        if os.path.isdir(carpeta_mundo(sid)):
            avance("Guardando el mundo actual, por las dudas")
            backup_crear({"id": sid, "tipo": "mundo", "nombre": "antes-de-cambiar-mundo"})
        cambiar_por(sid, armado, [])
        shutil.rmtree(os.path.dirname(origen), ignore_errors=True)
    finally:
        shutil.rmtree(armado, ignore_errors=True)
    return True


# ---------------------------------------------------------------- reinicios

# La 26.1 juntó los datos de jugadores en players/ y movió las dimensiones; se contemplan las dos formas.
DE_JUGADORES = ["playerdata", "stats", "advancements", "players/data", "players/stats", "players/advancements"]
DIMENSIONES = {"nether": ["DIM-1", "dimensions/minecraft/the_nether"], "end": ["DIM1", "dimensions/minecraft/the_end"]}
INSTALACION = re.compile(r"^(libraries|versions|\.fabric|\.(forge|fabric)-manifest\.json|\.install-.+|"
                         r"(minecraft_server|fabric-server|forge-).*\.jar)$")
CONFIG_PROPIA = {"Geyser-Fabric", "floodgate", "melius-commands"}


def borrar(r):
    if os.path.isdir(r) and not os.path.islink(r):
        shutil.rmtree(r)
    elif os.path.lexists(r):
        os.remove(r)


def conectados(sid):
    try:
        texto = re.sub(r"\x1b\[[0-9;]*m|§.", "", rcon(sid, "list uuids", timeout=6).stdout)
    except subprocess.TimeoutExpired:
        return {}
    return {u: n for n, u in re.findall(r"([^\s,:]+) \(([0-9a-f-]{36})\)", texto)}


def jugadores(d):
    mundo = carpeta_mundo(d["id"])
    nombres = {j["uuid"]: j["name"] for j in leer_json(ruta(d["id"], "data", "usercache.json"), [])}
    vistos = {}
    for c in ("playerdata", "players/data"):
        carpeta = os.path.join(mundo, c)
        for n in os.listdir(carpeta) if os.path.isdir(carpeta) else []:
            if re.match(r"^[0-9a-f-]{36}\.dat$", n):
                vistos[n[:36]] = int(os.path.getmtime(os.path.join(carpeta, n)) * 1000)
    # Minecraft crea el archivo de un jugador recién en el primer guardado, a los minutos o cuando sale.
    ahora = conectados(d["id"])
    return sorted(({"id": u, "nombre": ahora.get(u) or nombres.get(u, ""), "visto": vistos.get(u), "conectado": u in ahora}
                   for u in set(vistos) | set(ahora)), key=lambda j: (not j["conectado"], -(j["visto"] or 0)))


def limpiar(d):
    sid, que = d["id"], d["que"]
    exigir_apagado(sid)
    data, mundo = ruta(sid, "data"), carpeta_mundo(sid)
    uno = d.get("jugador")
    if uno and not re.match(r"^[0-9a-f-]{36}$", uno):
        raise Falla("Ese jugador no es válido.")
    if que in ("jugadores", "nether", "end") and not os.path.isdir(mundo):
        raise Falla("Todavía no hay un mundo.")
    completo = que in ("config", "todo") or (que == "mundo" and not os.path.isdir(mundo))
    if que != "instalacion" and (os.path.isdir(mundo) or (completo and tiene_contenido(sid))):
        avance("Haciendo un backup antes de borrar")
        backup_crear({"id": sid, "tipo": "completo" if completo else "mundo", "nombre": "antes-de-reiniciar"})
    avance("Borrando")
    if que == "jugadores":
        for c in DE_JUGADORES:
            carpeta = ruta(mundo, c)
            for n in os.listdir(carpeta) if os.path.isdir(carpeta) else []:
                if not uno or n.startswith(uno):
                    borrar(os.path.join(carpeta, n))
    elif que in DIMENSIONES:
        for c in DIMENSIONES[que]:
            borrar(ruta(mundo, c))
    elif que == "mundo":
        for n in os.listdir(mundo) if os.path.isdir(mundo) else []:
            if n != "datapacks":
                borrar(os.path.join(mundo, n))
        if d.get("listas"):
            for n in DEL_MUNDO:
                borrar(os.path.join(data, n))
        # Con la semilla vacía la imagen de Docker deja la anterior: hay que sacarla a mano.
        propiedades = os.path.join(data, "server.properties")
        if os.path.isfile(propiedades):
            with open(propiedades, encoding="utf-8") as f:
                texto = f.read()
            escribir(propiedades, re.sub(r"^level-seed=.*$", "level-seed=", texto, flags=re.M))
    elif que == "config":
        carpeta = ruta(data, "config")
        for n in os.listdir(carpeta) if os.path.isdir(carpeta) else []:
            if n not in CONFIG_PROPIA:
                borrar(os.path.join(carpeta, n))
    elif que == "instalacion":
        for n in os.listdir(data) if os.path.isdir(data) else []:
            if INSTALACION.match(n):
                borrar(os.path.join(data, n))
    elif que == "todo":
        if os.path.isfile(ruta(sid, "compose.json")):
            compose(sid, "down", timeout=180)
        if os.path.isfile(ruta(sid, "reinicios.json")):
            programar(sid, [])
        borrar(ruta(sid))
    else:
        raise Falla("No sé qué borrar.")
    return True


# ---------------------------------------------------------------- subidas

def subida_crear(d):
    base = ruta(".subidas")
    os.makedirs(base, exist_ok=True)
    for n in os.listdir(base):
        if time.time() - os.path.getmtime(os.path.join(base, n)) > 86400:
            shutil.rmtree(os.path.join(base, n), ignore_errors=True)
    os.makedirs(ruta(".subidas", nombre_simple(d["subida"])), exist_ok=True)
    return True


def subida_borrar(d):
    shutil.rmtree(ruta(".subidas", nombre_simple(d["subida"])), ignore_errors=True)
    return True


ACCIONES = {f.__name__: f for f in (
    estado, guardar_config, icono, icono_guardar, prender, apagar, comando, comandos, comandos_guardar, reglas, reglas_guardar, reinicios, reinicios_guardar, reinicio_programado, mods, mods_activar, mods_borrar, mods_agregar, mods_bajar, mods_empaquetar, jugadores, limpiar,
    pack_analizar, pack_aplicar, backups, backup_crear, backup_ruta, backup_borrar, backup_restaurar,
    mundo_importar, subida_crear, subida_borrar)}


def principal(argv):
    global RAIZ
    RAIZ = argv[1]
    try:
        emitir("R", ACCIONES[argv[2]](json.loads(base64.b64decode(argv[3]))))
    except Falla as e:
        emitir("E", str(e))
    except subprocess.TimeoutExpired:
        emitir("E", "La VM tardó demasiado en terminar.")
    except (OSError, urllib.error.URLError) as e:
        emitir("E", "Error en la VM: %s" % e)


if __name__ == "__main__":
    principal(sys.argv)
