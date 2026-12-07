#!/usr/bin/env python3
"""Baut data/nutrition/zutaten_basis.json + rezepte.json (Nährwerte werden aus Zutaten berechnet)."""
import json, os
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(R, "data", "nutrition")
PRUEF = "Opus-Review 07.12.2026: plausibilisiert aus Fachwissen (Souci-Fachmann-Kraut / USDA SR Legacy / typische dt. Etiketten), nicht live abgerufen; BLS-4.0-Abgleich offen"
# id: (name, kcal, protein, fett, kh, ballaststoffe je 100 g, quelle-Hinweis, stueck_g)
Z = {
"mager_quark":("Magerquark",67,12,0.3,4,0,"BLS 4.0: Speisequark mager",None),
"skyr":("Skyr natur",63,11,0.2,4,0,"Packungsangabe Handelsware",None),
"joghurt_15":("Naturjoghurt 1,5 % Fett",47,4.0,1.5,4.7,0,"BLS 4.0: Joghurt 1,5 % Fett",None),
"huettenkaese":("Hüttenkäse (körniger Frischkäse)",98,12.5,4.3,2.7,0,"USDA FDC: Cottage cheese, creamed (Näherung)",None),
"ei":("Ei (Größe M, roh, ohne Schale)",137,12.5,9.3,0.7,0,"BLS 4.0: Hühnerei Vollei",50),
"haehnchenbrust":("Hähnchenbrust, roh",106,23,1.2,0,0,"BLS 4.0: Hähnchen Brustfleisch ohne Haut",None),
"putenbrust":("Putenbrust, roh",105,24,1,0,0,"BLS 4.0: Pute Brustfleisch ohne Haut",None),
"thunfisch_dose":("Thunfisch im eigenen Saft, abgetropft",110,25,1,0,0,"Packungsangabe Handelsware",None),
"seelachs":("Seelachsfilet, roh",75,17,0.9,0,0,"BLS 4.0: Seelachs (Köhler)",None),
"kabeljau":("Kabeljaufilet, roh",77,17.8,0.7,0,0,"BLS 4.0: Kabeljau",None),
"garnelen":("Garnelen, roh (TK)",85,18,1,0.5,0,"USDA FDC: Shrimp, raw (Näherung)",None),
"tofu":("Tofu natur",120,13,7,1,1,"Packungsangabe Handelsware",None),
"linsen_rot":("Rote Linsen, trocken",340,24,1.5,50,11,"BLS 4.0: Linsen, trocken",None),
"kichererbsen":("Kichererbsen, Dose, abgetropft",120,7,2.5,15,5,"Packungsangabe Handelsware",None),
"kidneybohnen":("Kidneybohnen, Dose, abgetropft",100,7,0.5,14,6,"Packungsangabe Handelsware",None),
"weisse_bohnen":("Weiße Bohnen, Dose, abgetropft",95,6.5,0.5,14,5,"Packungsangabe Handelsware",None),
"edamame":("Edamame, TK, ausgelöst",121,11.9,5.2,3.7,5.2,"USDA FDC: Edamame, frozen, prepared (KH ohne Ballaststoffe umgerechnet)",None),
"champignons":("Champignons",18,2.9,0.3,0.6,1.9,"BLS 4.0: Champignon",None),
"zucchini":("Zucchini",19,1.5,0.4,2.1,1.1,"BLS 4.0: Zucchini",None),
"tomate":("Tomate",18,0.9,0.2,2.6,1.2,"BLS 4.0: Tomate",100),
"gurke":("Salatgurke",12,0.6,0.2,1.8,0.5,"BLS 4.0: Gurke",None),
"paprika":("Paprika rot",37,1,0.3,6,2,"BLS 4.0: Paprika rot",None),
"spinat":("Blattspinat",23,2.9,0.4,0.6,2.6,"BLS 4.0: Spinat",None),
"brokkoli":("Brokkoli",34,3.7,0.4,2.7,3,"BLS 4.0: Brokkoli",None),
"blumenkohl":("Blumenkohl",25,2.5,0.3,2.3,2.9,"BLS 4.0: Blumenkohl",None),
"karotte":("Möhre",35,0.9,0.2,7,3,"BLS 4.0: Möhre",None),
"zwiebel":("Zwiebel",28,1.2,0.3,5,1.7,"BLS 4.0: Zwiebel",None),
"knoblauch":("Knoblauch",140,6,0.1,28,2,"USDA FDC: Garlic, raw (Näherung)",3),
"kohlrabi":("Kohlrabi",25,1.7,0.1,3.7,1.4,"BLS 4.0: Kohlrabi",None),
"sauerkraut":("Sauerkraut",17,1.1,0.3,1.3,2,"BLS 4.0: Sauerkraut",None),
"rucola":("Rucola",25,2.6,0.7,2,1.6,"USDA FDC: Arugula, raw",None),
"kuerbis":("Hokkaido-Kürbis",45,1.0,0.1,9.7,2.0,"USDA FDC: Butternut squash, raw (KH ohne Ballaststoffe) als vorsichtige Näherung; generischer Gartenkürbis-Wert (ca. 25 kcal) unterschätzt Hokkaido",None),
"dosentomaten":("Tomaten, stückig (Dose)",21,1.2,0.2,3.5,1,"Packungsangabe Handelsware",None),
"himbeeren":("Himbeeren (frisch oder TK)",36,1.3,0.3,4.8,4.7,"BLS 4.0: Himbeere",None),
"apfel":("Apfel",54,0.3,0.4,11.5,2,"BLS 4.0: Apfel",150),
"haferflocken":("Haferflocken (zart oder kernig)",372,13.5,7,59,10,"Packungsangabe Handelsware",None),
"knaeckebrot":("Knäckebrot, Vollkorn",330,10,1.5,60,14,"Packungsangabe Handelsware",10),
"leinsamen":("Leinsamen, geschrotet",534,18,42,2,27,"USDA FDC: Flaxseed (Näherung)",None),
"olivenoel":("Olivenöl / Rapsöl",900,0,100,0,0,"BLS 4.0: Speiseöl (gerundet)",None),
"sojasauce":("Sojasauce",60,8,0,5,0,"Packungsangabe Handelsware",None),
"senf":("Senf, mittelscharf",80,6,5,4,0,"Packungsangabe Handelsware",None),
"tomatenmark":("Tomatenmark",80,4.5,0.5,14,4,"Packungsangabe Handelsware",None),
"gemuesebruehe":("Gemüsebrühe (fertig, verdünnt)",5,0.2,0.1,0.8,0,"Packungsangabe Handelsware (Pulver 1 TL/250 ml)",None),
"milch_15":("Milch 1,5 % Fett",47,3.4,1.5,4.9,0,"BLS 4.0: Milch 1,5 %",None),
"kartoffel":("Kartoffel, roh",72,2,0.1,15,2,"BLS 4.0: Kartoffel",None),
"kakao":("Backkakao, stark entölt, ungesüßt",300,21,11,11,33,"Typische dt. Etikettangabe stark entölt (ca. 11 % Fett); USDA-Wert enthielt Ballaststoffe in den KH",None),
}
STUECK = {k:v[7] for k,v in Z.items() if v[7]}
# Allergene (EU-LMIV Anhang II, Hauptallergene). "moeglich" = je nach Produkt, Etikett prüfen.
ALLERG = {"mager_quark":["milch"],"skyr":["milch"],"joghurt_15":["milch"],"huettenkaese":["milch"],"milch_15":["milch"],
  "ei":["ei"],"thunfisch_dose":["fisch"],"seelachs":["fisch"],"kabeljau":["fisch"],"garnelen":["krebstiere"],
  "tofu":["soja"],"edamame":["soja"],"sojasauce":["soja","gluten"],"senf":["senf"],"haferflocken":["gluten"],"knaeckebrot":["gluten"]}
ALLERG_MOEGLICH = {"gemuesebruehe":["sellerie","gluten"],"kakao":["milch"]}
FLEISCH_FISCH = {"haehnchenbrust","putenbrust","thunfisch_dose","seelachs","kabeljau","garnelen"}
FISCH = {"thunfisch_dose","seelachs","kabeljau","garnelen"}
TIERISCH = FLEISCH_FISCH | {"mager_quark","skyr","joghurt_15","huettenkaese","milch_15","ei"}
# Opus-Review: geänderte Werte mit Grund (Details: out/nutrition/opus_aenderungen.md)
PRUEF_NOTIZ = {
 "joghurt_15":"Protein 4,5→4,0, KH 5→4,7: dt. Etiketten 1,5 % typ. 3,7–4,3 g Protein; Energiebilanz passte nicht (51 statt 47 kcal).",
 "ei":"Stückgewicht 55→50 g: Größe M = 53–63 g mit Schale, essbarer Anteil ca. 88 %.",
 "champignons":"kcal 22→18, KH 0,3→0,6, Bst 1,5→1,9: Souci-Fachmann-Kraut Zuchtchampignon (ca. 15–20 kcal).",
 "zucchini":"Protein 2→1,5: Souci ca. 1,6 g, USDA 1,2 g.",
 "edamame":"KH 8,9→3,7: USDA-KH enthalten Ballaststoffe (5,2 g) – in DE/EU werden KH ohne Ballaststoffe angegeben (Doppelzählung).",
 "kuerbis":"kcal 28→45, KH 5→9,7: Hokkaido (C. maxima) hat deutlich mehr Trockenmasse als Gartenkürbis; vorsichtige Näherung bis zum BLS-Abgleich.",
 "kakao":"kcal 228→300, KH 57,9→11, Fett 13,7→11: USDA-KH enthielten Ballaststoffe (Doppelzählung); stark entölt = ca. 10–12 % Fett.",
}
def quelle_text(q):
    # ehrliche Kennzeichnung: Werte stammen nicht aus einem BLS-Abruf
    if q.startswith("BLS 4.0: "): return "Näherungswert aus dt. Nährwerttabellen (gerundet); BLS-4.0-Abgleich offen – Zieleintrag: "+q[9:]
    return q
def zdb():
    return {k:{"id":k,"name":v[0],"je_100g":{"kcal":v[1],"protein_g":v[2],"fett_g":v[3],"kh_g":v[4],"ballaststoffe_g":v[5]},
      "stueck_g":v[7],"quelle":quelle_text(v[6]),"allergene":ALLERG.get(k,[]),"allergene_moeglich":ALLERG_MOEGLICH.get(k,[]),
      "verifiziert":False,"pruefung":PRUEF+(" – geändert: "+PRUEF_NOTIZ[k] if k in PRUEF_NOTIZ else "")} for k,v in Z.items()}

# Rezepte: id, titel, kategorie, min, tags, zutaten[(id,g,anzeige)], schritte, tipp
M="mahlzeit"
RZ=[
("quark-beeren-bowl","Quark-Beeren-Bowl","fruehstueck",5,["vegetarisch","ohne-kochen"],
 [("mager_quark",200,"200 g Magerquark"),("himbeeren",80,"80 g Himbeeren"),("leinsamen",5,"1 TL geschrotete Leinsamen")],
 ["Quark in eine Schale geben und glatt rühren.","Himbeeren darauf verteilen, Leinsamen darüberstreuen.","Bei Bedarf mit Zimt oder Süßstoff abschmecken."],
 "TK-Himbeeren vorher kurz durcherhitzen (z. B. im Topf aufkochen) und abkühlen lassen – das BfR rät dazu bei TK-Beeren, die nicht gegart gegessen werden. Mit Joghurt statt Quark wird es cremiger, hat aber weniger Eiweiß."),
("skyr-apfel-zimt","Skyr mit Apfel und Zimt","fruehstueck",7,["vegetarisch","ohne-kochen"],
 [("skyr",200,"200 g Skyr"),("apfel",100,"2/3 Apfel, gerieben"),("haferflocken",20,"2 EL Haferflocken")],
 ["Apfel waschen und grob raspeln.","Skyr mit Apfel und Haferflocken verrühren.","Mit reichlich Zimt bestäuben, kurz durchziehen lassen."],
 "Haferflocken weglassen spart etwa 75 kcal."),
("kakao-quark","Kakao-Quark","fruehstueck",3,["vegetarisch","ohne-kochen"],
 [("mager_quark",200,"200 g Magerquark"),("kakao",5,"1 TL Backkakao"),("milch_15",30,"3 EL Milch")],
 ["Kakao mit der Milch glatt rühren.","Quark unterheben, bis eine gleichmäßige Creme entsteht.","Nach Geschmack mit Süßstoff oder Vanille abrunden."],
 "Sättigt als Snack am späten Nachmittag."),
("ruehrei-spinat","Rührei mit Spinat","fruehstueck",10,["vegetarisch","glutenfrei"],
 [("ei",100,"2 Eier (Größe M)"),("spinat",100,"100 g Blattspinat"),("zwiebel",20,"1/4 Zwiebel"),("olivenoel",3,"3 g Öl (gut ½ TL)")],
 ["Zwiebel fein würfeln und im Öl glasig dünsten.","Spinat dazugeben und zusammenfallen lassen.","Eier verquirlen, darübergießen und unter Rühren stocken lassen.","Mit Salz, Pfeffer und Muskat würzen."],
 "TK-Spinat vorher auftauen und ausdrücken."),
("pilz-omelett","Pilz-Omelett","fruehstueck",12,["vegetarisch","glutenfrei"],
 [("ei",100,"2 Eier (Größe M)"),("champignons",100,"100 g Champignons"),("olivenoel",3,"3 g Öl (gut ½ TL)")],
 ["Champignons in Scheiben schneiden und im Öl anbraten, bis das Wasser verdampft ist.","Eier verquirlen, würzen und über die Pilze gießen.","Bei kleiner Hitze stocken lassen, zusammenklappen."],
 "Eine Handvoll Petersilie bringt Frische ohne Kalorien."),
("huettenkaese-teller","Hüttenkäse-Gemüse-Teller","fruehstueck",8,["vegetarisch","ohne-kochen"],
 [("huettenkaese",150,"150 g Hüttenkäse"),("gurke",100,"1/3 Gurke"),("tomate",100,"1 Tomate"),("knaeckebrot",20,"2 Scheiben Knäckebrot")],
 ["Gurke und Tomate in Scheiben schneiden.","Hüttenkäse mit Pfeffer und Kräutern anrichten.","Knäckebrot dazu essen."],
 "Ohne Knäckebrot sind es rund 65 kcal weniger."),
("overnight-oats-light","Overnight Oats light","fruehstueck",5,["vegetarisch","vorbereiten"],
 [("haferflocken",30,"3 EL Haferflocken"),("skyr",120,"120 g Skyr"),("milch_15",60,"60 ml Milch"),("himbeeren",50,"50 g Himbeeren")],
 ["Haferflocken, Skyr und Milch in ein Glas rühren.","Über Nacht im Kühlschrank quellen lassen.","Morgens mit Himbeeren toppen."],
 "Am Vorabend angesetzt, ist das Frühstück morgens sofort fertig. TK-Himbeeren vorher kurz durcherhitzen (BfR-Empfehlung für TK-Beeren)."),
("thunfisch-bohnen-salat","Thunfisch-Bohnen-Salat","mittag",10,["pescetarisch","ohne-kochen","glutenfrei"],
 [("thunfisch_dose",80,"1 kleine Dose Thunfisch im eigenen Saft"),("kidneybohnen",60,"60 g Kidneybohnen"),("gurke",150,"1/2 Gurke"),("paprika",50,"1/3 Paprika"),("joghurt_15",50,"50 g Joghurt"),("senf",5,"1 TL Senf")],
 ["Gurke und Paprika würfeln.","Joghurt mit Senf, Salz und Pfeffer zum Dressing verrühren.","Thunfisch und Bohnen mit dem Gemüse vermengen, Dressing unterheben."],
 "Bohnen vorher gut abspülen."),
("haehnchen-gemuesepfanne","Hähnchen-Gemüse-Pfanne","mittag",20,["glutenfrei-moeglich"],
 [("haehnchenbrust",120,"120 g Hähnchenbrust"),("paprika",100,"1 kleine Paprika"),("zucchini",100,"1/2 Zucchini"),("zwiebel",30,"1/2 kleine Zwiebel"),("olivenoel",4,"4 g Öl (knapp 1 TL)"),("sojasauce",5,"1 TL Sojasauce")],
 ["Fleisch in Streifen schneiden, Gemüse in mundgerechte Stücke.","Öl erhitzen, Fleisch rundum anbraten, bis es innen nicht mehr rosa ist, und herausnehmen.","Zwiebel und Gemüse 5 bis 6 Minuten braten.","Fleisch zurückgeben, mit Sojasauce und Pfeffer abschmecken."],
 "Antihaft-Pfanne verwenden, dann reicht wenig Öl."),
("pute-brokkoli-pfanne","Pute mit Brokkoli und Knoblauch","mittag",20,["glutenfrei-moeglich"],
 [("putenbrust",120,"120 g Putenbrust"),("brokkoli",200,"200 g Brokkoli"),("knoblauch",3,"1 Zehe Knoblauch"),("olivenoel",4,"4 g Öl (knapp 1 TL)"),("sojasauce",8,"2 TL Sojasauce")],
 ["Brokkoli in Röschen teilen und 3 Minuten in Salzwasser vorgaren.","Putenbrust in Streifen anbraten, bis sie durchgegart ist.","Knoblauch und Brokkoli zugeben, mit einem Schuss Kochwasser und Sojasauce ablöschen.","Kurz einkochen lassen."],
 "Sehr hohes Eiweiß-zu-Kalorien-Verhältnis."),
("rote-linsen-suppe","Rote-Linsen-Suppe","mittag",25,["vegan","glutenfrei"],
 [("linsen_rot",40,"40 g rote Linsen"),("karotte",80,"1 Möhre"),("zwiebel",40,"1/2 Zwiebel"),("dosentomaten",100,"100 g stückige Tomaten"),("gemuesebruehe",300,"300 ml Gemüsebrühe"),("olivenoel",3,"3 g Öl (gut ½ TL)")],
 ["Zwiebel und Möhre würfeln, im Öl anschwitzen.","Linsen, Tomaten und Brühe zugeben.","15 bis 20 Minuten köcheln, bis die Linsen zerfallen.","Mit Kreuzkümmel, Salz und Zitronensaft würzen."],
 "Lässt sich gut auf Vorrat kochen und einfrieren."),
("weisse-bohnen-tomatensuppe","Weiße-Bohnen-Tomatensuppe","mittag",20,["vegan","glutenfrei"],
 [("weisse_bohnen",120,"120 g weiße Bohnen"),("dosentomaten",200,"200 g stückige Tomaten"),("zwiebel",40,"1/2 Zwiebel"),("knoblauch",3,"1 Zehe Knoblauch"),("tomatenmark",10,"2 TL Tomatenmark"),("olivenoel",3,"3 g Öl (gut ½ TL)")],
 ["Zwiebel und Knoblauch im Öl andünsten, Tomatenmark kurz mitrösten.","Tomaten und Bohnen zugeben, 10 Minuten köcheln.","Einen Teil mit dem Stabmixer pürieren.","Mit Oregano, Salz und Pfeffer abschmecken."],
 "Reich an Ballaststoffen – das sättigt viele gut."),
("garnelen-zucchini","Garnelen auf Zucchini-Spaghetti","abend",15,["pescetarisch","glutenfrei"],
 [("garnelen",120,"120 g Garnelen"),("zucchini",300,"1 große Zucchini"),("knoblauch",4,"1 Zehe Knoblauch"),("tomate",100,"1 Tomate"),("olivenoel",5,"5 g Öl (1 TL)")],
 ["Zucchini mit dem Sparschäler oder Spiralschneider zu Streifen schneiden.","Garnelen mit Knoblauch im Öl 2 bis 3 Minuten anbraten, bis sie rundum rosa und durchgegart sind.","Tomatenwürfel und Zucchini zugeben, 2 Minuten mitgaren.","Mit Zitrone, Salz und Pfeffer abschmecken."],
 "Zucchini nicht zu lange garen, sonst wird sie wässrig."),
("kabeljau-gemuese","Kabeljau auf Kohlrabi-Möhren-Bett","abend",25,["pescetarisch","glutenfrei"],
 [("kabeljau",200,"200 g Kabeljaufilet"),("kohlrabi",150,"1/2 Kohlrabi"),("karotte",100,"1 Möhre"),("olivenoel",5,"5 g Öl (1 TL)"),("senf",5,"1 TL Senf")],
 ["Kohlrabi und Möhre in dünne Stifte schneiden, im Öl 5 Minuten dünsten.","Fisch salzen, mit Senf bestreichen und auf das Gemüse legen.","Zugedeckt 8 bis 10 Minuten bei mittlerer Hitze garen, bis der Fisch nicht mehr glasig ist."],
 "Tiefkühlfisch langsam im Kühlschrank auftauen."),
("seelachs-ofengemuese","Seelachs mit Ofengemüse","abend",30,["pescetarisch","glutenfrei"],
 [("seelachs",180,"180 g Seelachsfilet"),("blumenkohl",200,"200 g Blumenkohl"),("paprika",100,"1 Paprika"),("olivenoel",5,"5 g Öl (1 TL)")],
 ["Ofen auf 200 °C vorheizen.","Blumenkohl und Paprika mit dem Öl mischen, 15 Minuten backen.","Fisch dazulegen und weitere 10 bis 12 Minuten garen.","Mit Zitrone und Kräutern servieren."],
 "Alles auf einem Blech: wenig Abwasch."),
("tofu-gemuese-pfanne","Tofu-Gemüse-Pfanne","abend",20,["vegan"],
 [("tofu",150,"150 g Tofu"),("brokkoli",150,"150 g Brokkoli"),("champignons",100,"100 g Champignons"),("sojasauce",10,"2 TL Sojasauce"),("olivenoel",5,"5 g Öl (1 TL)")],
 ["Tofu abtropfen lassen und würfeln.","Im Öl rundum knusprig anbraten.","Pilze und Brokkoli zugeben und 6 Minuten braten.","Mit Sojasauce ablöschen."],
 "Tofu vorher kurz mit Küchenpapier pressen: wird knuspriger."),
("tofu-ruehrei","Tofu-Rührei","fruehstueck",10,["vegan"],
 [("tofu",150,"150 g Tofu"),("paprika",80,"1/2 Paprika"),("zwiebel",20,"1/4 Zwiebel"),("sojasauce",5,"1 TL Sojasauce"),("olivenoel",4,"4 g Öl (knapp 1 TL)")],
 ["Tofu mit der Gabel zerbröseln.","Zwiebel und Paprika im Öl anbraten.","Tofu zugeben, 5 Minuten braten.","Mit Sojasauce, Kurkuma und Pfeffer würzen."],
 "Kurkuma färbt eierähnlich gelb."),
("kichererbsen-spinat","Kichererbsen-Spinat-Pfanne","mittag",15,["vegetarisch","glutenfrei"],
 [("kichererbsen",120,"120 g Kichererbsen"),("spinat",200,"200 g Blattspinat"),("zwiebel",40,"1/2 Zwiebel"),("knoblauch",3,"1 Zehe Knoblauch"),("olivenoel",4,"4 g Öl (knapp 1 TL)"),("joghurt_15",50,"50 g Joghurt")],
 ["Zwiebel und Knoblauch im Öl anbraten.","Kichererbsen zugeben und 3 Minuten mitbraten.","Spinat unterheben, bis er zusammenfällt.","Mit Kreuzkümmel würzen, Joghurt als Klecks darauf geben."],
 "Auch mit TK-Spinat gut machbar."),
("chili-ohne-fleisch","Schnelles Bohnen-Chili","abend",25,["vegan","glutenfrei"],
 [("kidneybohnen",120,"120 g Kidneybohnen"),("dosentomaten",200,"200 g stückige Tomaten"),("paprika",100,"1 Paprika"),("zwiebel",40,"1/2 Zwiebel"),("tomatenmark",10,"2 TL Tomatenmark"),("olivenoel",3,"3 g Öl (gut ½ TL)")],
 ["Zwiebel und Paprika würfeln und im Öl anbraten.","Tomatenmark kurz mitrösten, Tomaten und Bohnen zugeben.","15 Minuten köcheln lassen.","Mit Chili, Paprikapulver und Kreuzkümmel abschmecken."],
 "Schmeckt am nächsten Tag noch besser."),
("edamame-salat","Edamame-Rucola-Salat","mittag",10,["vegan"],
 [("edamame",100,"100 g Edamame"),("gurke",100,"1/3 Gurke"),("karotte",50,"1/2 Möhre"),("rucola",30,"eine Handvoll Rucola"),("sojasauce",8,"2 TL Sojasauce")],
 ["Edamame nach Packungsangabe garen (meist 3 bis 5 Minuten in kochendem Wasser) und kalt abschrecken.","Gurke würfeln, Möhre raspeln.","Alles mit Rucola mischen und mit Sojasauce und Zitronensaft anmachen."],
 "Guter Eiweißlieferant ohne tierische Produkte."),
("eiersalat-quark","Eiersalat mit Quark","mittag",15,["vegetarisch"],
 [("ei",100,"2 Eier (Größe M)"),("mager_quark",60,"60 g Magerquark"),("senf",5,"1 TL Senf"),("gurke",100,"1/3 Gurke"),("knaeckebrot",20,"2 Scheiben Knäckebrot")],
 ["Eier 9 Minuten hart kochen, abschrecken, pellen und würfeln.","Quark mit Senf, Salz und Pfeffer verrühren.","Eier und gewürfelte Gurke unterheben, auf Knäckebrot essen."],
 "Quark statt Mayonnaise spart viel Fett: 2 EL Salatmayonnaise haben etwa 150 kcal mehr."),
("blumenkohlsuppe","Cremige Blumenkohlsuppe","abend",25,["vegetarisch","glutenfrei"],
 [("blumenkohl",250,"250 g Blumenkohl"),("kartoffel",80,"1 kleine Kartoffel"),("zwiebel",30,"1/2 kleine Zwiebel"),("gemuesebruehe",300,"300 ml Gemüsebrühe"),("skyr",50,"50 g Skyr")],
 ["Zwiebel, Kartoffel und Blumenkohl klein schneiden.","In der Brühe 15 Minuten weich kochen.","Fein pürieren, Skyr einrühren (nicht mehr kochen).","Mit Muskat, Salz und Pfeffer abschmecken."],
 "Skyr gibt Cremigkeit und Eiweiß statt Sahne."),
("sauerkraut-pute","Sauerkraut-Pfanne mit Pute","abend",25,["glutenfrei"],
 [("putenbrust",100,"100 g Putenbrust"),("sauerkraut",200,"200 g Sauerkraut"),("kartoffel",100,"1 kleine Kartoffel"),("zwiebel",30,"1/2 kleine Zwiebel"),("olivenoel",3,"3 g Öl (gut ½ TL)")],
 ["Kartoffel in Würfel schneiden und 10 Minuten vorkochen.","Pute in Würfeln mit der Zwiebel im Öl rundum anbraten.","Sauerkraut und Kartoffeln zugeben, 8 Minuten schmoren.","Mit Kümmel und Pfeffer würzen."],
 "Kümmel ist der klassische Begleiter zu Sauerkraut."),
("kuerbis-kichererbsen-suppe","Kürbis-Kichererbsen-Suppe","abend",30,["vegan","glutenfrei"],
 [("kuerbis",250,"250 g Hokkaido"),("kichererbsen",60,"60 g Kichererbsen"),("zwiebel",40,"1/2 Zwiebel"),("gemuesebruehe",300,"300 ml Gemüsebrühe"),("olivenoel",3,"3 g Öl (gut ½ TL)")],
 ["Kürbis (Schale bleibt dran) würfeln, Zwiebel hacken.","Im Öl anschwitzen, mit Brühe 15 Minuten garen.","Kichererbsen zugeben, Suppe grob pürieren.","Mit Ingwer, Curry und Salz abschmecken."],
 "Ein Teil der Kichererbsen ganz lassen, das gibt Biss. Eher eiweißarm (ca. 8 g): am Fasttag mit einer eiweißreichen Mahlzeit kombinieren, z. B. Kakao-Quark oder Tofu-Rührei."),
("quark-dip-gemuese","Kräuterquark-Dip mit Gemüsesticks","snack",10,["vegetarisch","ohne-kochen","glutenfrei"],
 [("mager_quark",150,"150 g Magerquark"),("gurke",50,"1/6 Gurke, fein gerieben"),("kohlrabi",100,"1/2 Kohlrabi"),("karotte",100,"1 Möhre"),("knoblauch",2,"1/2 Zehe Knoblauch")],
 ["Quark mit geriebener Gurke, Knoblauch, Salz und Kräutern verrühren.","Kohlrabi und Möhre in Stifte schneiden.","Zum Dippen servieren."],
 "Gut als kleiner Abendsnack."),
]

def calc(zut):
    t=dict(kcal=0,protein_g=0,fett_g=0,kh_g=0,ballaststoffe_g=0)
    for zid,g,_ in zut:
        d=Z[zid]; f=g/100
        t["kcal"]+=d[1]*f; t["protein_g"]+=d[2]*f; t["fett_g"]+=d[3]*f; t["kh_g"]+=d[4]*f; t["ballaststoffe_g"]+=d[5]*f
    return {"kcal":round(t["kcal"]),"protein_g":round(t["protein_g"],1),"fett_g":round(t["fett_g"],1),"kh_g":round(t["kh_g"],1),"ballaststoffe_g":round(t["ballaststoffe_g"],1)}

recs=[]
for rid,titel,kat,mins,tags,zut,steps,tipp in RZ:
    n=calc(zut)
    assert all(z in Z for z,_,_ in zut),rid
    ids={z for z,_,_ in zut}
    al=sorted({x for z in ids for x in ALLERG.get(z,[])})
    alm=sorted({x for z in ids for x in ALLERG_MOEGLICH.get(z,[])}-set(al))
    # Tag-Konsistenz (Opus-Review): Ernährungsformen und glutenfrei gegen Zutaten prüfen
    if "vegan" in tags: assert not ids&TIERISCH,(rid,"vegan")
    if "vegetarisch" in tags: assert not ids&FLEISCH_FISCH,(rid,"vegetarisch")
    if "pescetarisch" in tags: assert not ids&(FLEISCH_FISCH-FISCH),(rid,"pescetarisch")
    if "glutenfrei" in tags: assert "gluten" not in al,(rid,"glutenfrei")
    assert n["kcal"]<=500,(rid,n["kcal"])
    recs.append({"id":rid,"titel":titel,"kategorie":kat,"portionen":1,"zeit_min":mins,"tags":tags,"fasttag_geeignet":True,
      "allergene":al,"allergene_moeglich":alm,
      "zutaten":[{"lebensmittel_id":z,"menge_g":g,"anzeige":a} for z,g,a in zut],
      "schritte":steps,"tipp":tipp,"naehrwerte_je_portion":n,
      "protein_kcal_anteil_pct":round(n["protein_g"]*4/n["kcal"]*100),
      "nur_geschmack_zusaetze":"Salz, Pfeffer, Kräuter, Gewürze, Zitronensaft und Süßstoff sind nicht eingerechnet (praktisch 0 kcal)."})
by={r["id"]:r for r in recs}
def combo(name,ids):
    k=sum(by[i]["naehrwerte_je_portion"]["kcal"] for i in ids); p=sum(by[i]["naehrwerte_je_portion"]["protein_g"] for i in ids)
    assert k<=500,(name,k)
    return {"name":name,"rezepte":ids,"kcal":k,"protein_g":round(p,1)}
combos=[combo("Zwei Mahlzeiten: Fisch",["quark-beeren-bowl","kabeljau-gemuese"]),
 combo("Zwei Mahlzeiten: Hähnchen",["kakao-quark","haehnchen-gemuesepfanne"]),
 combo("Pflanzlich",["tofu-ruehrei","rote-linsen-suppe"]),
 combo("Warm und leicht",["skyr-apfel-zimt","blumenkohlsuppe"]),
 combo("Drei kleine Mahlzeiten",["kakao-quark","edamame-salat","quark-dip-gemuese"]),
 combo("Eier",["ruehrei-spinat","weisse-bohnen-tomatensuppe"])]
doc={"schema_version":"0.2-entwurf","beschreibung":"Fasttag-Rezepte (Entwurf, Opus-Review 07.12.2026). Eigene Texte. Allergene nach EU-LMIV Anhang II aus den Zutaten abgeleitet (allergene_moeglich = je nach Produkt, Etikett prüfen). Nährwerte = Summe aus data/nutrition/zutaten_basis.json (Werte je 100 g, Näherung, noch nicht gegen BLS 4.0 verifiziert). Keine Diagnose, keine Therapie.",
 "fasttag_richtwert_kcal":500,"rezepte":recs,"tageskombis":combos}
json.dump(doc,open(os.path.join(OUT,"rezepte.json"),"w",encoding="utf-8"),ensure_ascii=False,indent=1)
json.dump({"schema_version":"0.2-entwurf","hinweis":"je_100g sind gerundete Näherungswerte (Quelle je Zutat), im Opus-Review plausibilisiert, aber NICHT gegen einen BLS-4.0-Abruf geprüft. Vor Release gegen BLS 4.0 / Packung prüfen (verifiziert=false). KH immer ohne Ballaststoffe (EU-Konvention).","zutaten":zdb()},
 open(os.path.join(OUT,"zutaten_basis.json"),"w",encoding="utf-8"),ensure_ascii=False,indent=1)
for r in recs: print(f'{r["id"]:30s}{r["naehrwerte_je_portion"]["kcal"]:5d} kcal P{r["naehrwerte_je_portion"]["protein_g"]:5.1f} {r["protein_kcal_anteil_pct"]}%')
for c in combos: print(c)
