#!/usr/bin/env python3
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1] / "web/src/i18n/locales"

am_extra = {
    "footer": {
        "rights": "#1 \u12e8\u12a2\u1275\u12ee\u1335\u12eb Crowdfunding \u1218\u12f5\u1228\u12a9\u1362",
        "links": "\u12e8\u130d\u122d\u130d \u12a0\u1308\u1293\u1296\u127d",
        "terms": "\u12c8\u120e\u127d &\u12a0\u1235\u1270\u12eb\u12e8\u1275",
        "contact": "\u12a0\u130d\u1293\u1299",
    },
    "terms": {
        "title": "\u12c8\u120e\u127d &\u12a0\u1235\u1270\u12eb\u12e8\u1275",
        "lead": "huluFund \u12a8\u1218\u1320\u1240\u121d \u1260\u1325\u1295\u1243\u1244 \u12eb\u1295\u1265\u1261\u1362",
        "disclaimerTitle": "\u12a0\u1235\u1348\u120b\u130a \u12a0\u1235\u1270\u12eb\u12e8\u1275",
        "disclaimerBody": (
            "huluFund \u1260\u1308\u1295\u12d8\u1265 \u121b\u1230\u1263\u1230\u1262\u12eb\u12ce\u127d \u120b\u12ed "
            "\u12e8\u121a\u1208\u1240 \u1211\u1209\u1295\u121d \u1218\u1228\u1303 \u1208\u121b\u1228\u130b\u1308\u1325 "
            "\u120b\u120d\u1270\u1323\u12f0\u121d\u1362 \u12f0\u130b\u134a\u12ce\u127d \u12a8\u12a0\u12d8\u130b\u1302\u12ce\u127d "
            "\u12e8\u121a\u1240\u122d\u1261 \u1293\u1278\u12cd\u1362"
        ),
        "safeSpaceTitle": "\u12a5\u122d\u12f3\u1273 \u1208\u1218\u1320\u12e8\u1245 \u12f0\u1205\u1295 \u1260\u1273",
        "safeSpaceBody": (
            "huluFund \u1230\u12ce\u127d \u1273\u122a\u12ab\u1278\u12cd\u1295 \u12a5\u1295\u12f2\u12eb\u130b\u1229 "
            "\u12e8\u1270\u1348\u1320\u1228\u1290\u12cd \u2014 \u12a5\u12eb\u1295\u12f3\u1295\u12f1 \u1230\u12cd "
            "\u134d\u120b\u130e\u1276\u127d\u1295 \u1208\u12d3\u1208\u1219 \u1208\u121b\u121d\u1323\u1275 "
            "\u12f0\u1205\u1295 \u1260\u1273 \u12ed\u1308\u1263\u12cd\u12eb\u120d\u1362"
        ),
        "userTitle": "\u12e8\u12a5\u122d\u1235\u12ce \u120b\u120d\u1272\u1295\u12ce\u127d",
        "userBody": (
            "\u12a0\u12d8\u130b\u1302\u12ce\u127d \u12a5\u12cd\u1290\u1270\u12db \u1218\u1228\u1303 "
            "\u121b\u1230\u1228\u1275 \u12a0\u1208\u1260\u127b\u1278\u12cb\u120d\u1362 "
            "\u12f0\u130b\u134a\u12ce\u127d \u12a8\u1218\u1208\u1308\u1235 \u1260\u1325\u1295\u1243\u1244 "
            "\u12ed\u1308\u121d\u130d\u1219\u1362"
        ),
        "platformTitle": "huluFund \u12e8\u121a\u1230\u122b\u12cd",
        "platformBody": "PLACEHOLDER",
    },
    "contact": {
        "title": "\u12a8 huluFund \u1261\u12f5\u1295 \u130b\u122d \u12eb\u1309\u1299",
        "lead": "\u1218\u120d\u12a5\u12ad\u1275 \u12ed\u120b\u12ad\u1201 \u2014 \u1260\u1241\u120d\u1261 \u12ed\u1308\u1263\u129b\u120d\u1362",
        "name": "\u1235\u121d\u12ce",
        "phone": "\u1235\u120d\u12ad \u1241\u1325\u122d",
        "phonePlaceholder": "+251\u2026",
        "message": "\u1218\u120d\u12a5\u12ad\u1275",
        "messagePlaceholder": "\u12a5\u1295\u12f4\u1275 \u12a5\u1295\u12f0\u1308\u12cd\u121d?",
        "send": "\u1218\u120d\u12a5\u12ad\u1275 \u120b\u12ad",
        "sending": "\u1260\u1218\u120b\u12ad \u120b\u12ed\u2026",
        "success": "\u12a0\u1218\u1230\u130d\u1295\u12ce\u1295 \u2014 \u1218\u120d\u12a5\u12ad\u1275\u12ce \u1208\u1261\u12f5\u1291 \u1270\u120b\u12a8\u1362",
        "sendFailed": "\u1218\u120d\u12a5\u12ad\u1275 \u121b\u120b\u12ad \u12a0\u120d\u1270\u127b\u1208\u121d\u1362",
        "errName": "\u12a5\u1263\u12ad\u12ce \u1235\u121d\u12ce\u1295 \u12eb\u1235\u1308\u1261\u1362",
        "errPhone": "\u12a5\u1263\u12ad\u12ce \u1275\u12ad\u12ad\u1208\u129b \u1235\u120d\u12ad \u1241\u1325\u122d \u12eb\u1235\u1308\u1261\u1362",
        "errMessage": "\u12a5\u1263\u12ad\u12ce \u122d\u12d8\u121d \u1218\u120d\u12a5\u12ad\u1275 \u12ed\u133d\u1349 (\u1260\u1275\u1295\u123b 10 \u134a\u12f0\u120e\u127d)\u1362",
    },
}

om_extra = {
    "footer": {
        "rights": "#1 Platformii crowdfunding Itoophiyaatiif.",
        "links": "Linkii footer",
        "terms": "Haala & disclaimer",
        "contact": "Quunnamtii",
    },
    "terms": {
        "title": "Haala & disclaimer",
        "lead": "huluFund fayyadamuu dura kun mee dubbisi.",
        "disclaimerTitle": "Disclaimer barbaachisaa",
        "disclaimerBody": (
            "huluFund odeeffannoo fundraiser irratti maxxanfame hunda mirkaneessuuf "
            "itin gaafatamaa miti. Seenaa fi ibsi qopheessitoota irraa dhufa. "
            "Kennaan ofiin isaa yaada kennuu qaba."
        ),
        "safeSpaceTitle": "Iddoo nageenyaa gargaarsa gaafachuuf",
        "safeSpaceBody": (
            "huluFund namoonni seenaa isaanii akka qoodan jira — sababiin isaa "
            "namni hundi fedhii isaa addunyaatti fiduuf iddoo nageenyaa qabaachuu qaba."
        ),
        "userTitle": "Itti gaafatamummaa kee",
        "userBody": (
            "Qopheessonni odeeffannoo dhugaa maxxansuu qabu. Deeggartoanni fundraiser "
            "of eeggannoodhaan ilaaluu qabu."
        ),
        "platformTitle": "huluFund maal hojjeta",
        "platformBody": (
            "Platformii fi meeshaalee kenna. Kun fundraiser hundi mataa isaa "
            "mirkanaa'uu isaa hin jechu. Gaaffii yoo qabaatte garee keenya quunnami."
        ),
    },
    "contact": {
        "title": "Garee huluFund quunnami",
        "lead": "Ergaa nuuf ergi — saffisaan deebii kenna.",
        "name": "Maqaa kee",
        "phone": "Lakkoofsa bilbilaa",
        "phonePlaceholder": "+251…",
        "message": "Ergaa",
        "messagePlaceholder": "Akkamitti si gargaaruu dandeenya?",
        "send": "Ergaa ergi",
        "sending": "Ergaa jira…",
        "success": "Galatoomi — ergaan kee gareetti ergameera.",
        "sendFailed": "Ergaa erguu hin dandeenye. Irra deebi'ii yaali.",
        "errName": "Mee maqaa kee galchi.",
        "errPhone": "Mee lakkoofsa bilbilaa sirrii galchi.",
        "errMessage": "Ergaa dheerina qabu barreessi (daqiiqaa 10 ol).",
    },
}

# Fix accidental typo in am terms.platformBody if present
am_platform = (
    "\u12e8\u1308\u1295\u12d8\u1265 \u121b\u1230\u1263\u1230\u1262\u12eb\u12ce\u127d\u1295 "
    "\u12a5\u1293\u1235\u1270\u1293\u130d\u120d\u120d\u1295\u1362 \u12ed\u1205 \u1201\u1209\u1295\u121d "
    "\u12a0\u1245\u122b\u122d \u1260\u1290\u1325\u120d \u121b\u1228\u130b\u1308\u1321 "
    "\u12a0\u12ed\u1218\u1208\u12ad\u1275\u121d\u1362"
)
am_extra["terms"]["platformBody"] = am_platform

for name, extra in (("am", am_extra), ("om", om_extra)):
    path = root / f"{name}.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data["footer"] = extra["footer"]
    data["terms"] = extra["terms"]
    data["contact"] = extra["contact"]
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(name, "updated")
