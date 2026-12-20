"""Erzeugt synthetische v0.3-Datenbanken (Schema 1:1 aus dem alten db.py) für die Migrationstests. Keine echten Daten."""
import json
import sqlite3

ALT_SCHEMA = """
CREATE TABLE exercises (id INTEGER PRIMARY KEY, wger_id INTEGER UNIQUE, name TEXT NOT NULL, description TEXT DEFAULT '',
  category TEXT DEFAULT '', muscles TEXT DEFAULT '[]', muscles_secondary TEXT DEFAULT '[]', equipment TEXT DEFAULT '[]',
  image_url TEXT DEFAULT '', image_local TEXT DEFAULT '', license TEXT DEFAULT '', knee_safe INTEGER, favorite INTEGER DEFAULT 0,
  custom INTEGER DEFAULT 0, notes TEXT DEFAULT '', images TEXT DEFAULT '[]', video_url TEXT DEFAULT '', wger_video TEXT DEFAULT '',
  katalog TEXT DEFAULT '');
CREATE TABLE plans (id INTEGER PRIMARY KEY, name TEXT NOT NULL, location TEXT DEFAULT 'Zuhause', notes TEXT DEFAULT '',
  created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE plan_items (id INTEGER PRIMARY KEY, plan_id INTEGER NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  exercise_id INTEGER NOT NULL REFERENCES exercises(id), position INTEGER DEFAULT 0, sets INTEGER DEFAULT 3, reps INTEGER,
  weight REAL, duration_s INTEGER, rest_s INTEGER DEFAULT 60, note TEXT DEFAULT '');
CREATE TABLE sessions (id INTEGER PRIMARY KEY, plan_id INTEGER REFERENCES plans(id) ON DELETE SET NULL, name TEXT DEFAULT '',
  location TEXT DEFAULT 'Zuhause', started TEXT NOT NULL, finished TEXT, note TEXT DEFAULT '');
CREATE TABLE session_sets (id INTEGER PRIMARY KEY, session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  exercise_id INTEGER NOT NULL REFERENCES exercises(id), position INTEGER DEFAULT 0, set_no INTEGER DEFAULT 1, reps INTEGER,
  weight REAL, duration_s INTEGER, done INTEGER DEFAULT 0, note TEXT DEFAULT '');
CREATE TABLE fasting_log (date TEXT PRIMARY KEY, day_type TEXT, done INTEGER, kcal INTEGER, note TEXT DEFAULT '');
CREATE TABLE body (id INTEGER PRIMARY KEY, date TEXT NOT NULL, weight REAL, waist REAL, note TEXT DEFAULT '');
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
"""


def leer(pfad):
    c = sqlite3.connect(pfad)
    c.executescript(ALT_SCHEMA)
    c.commit()
    c.close()


def realistisch(pfad):
    """Mit Sonderfällen: Umlaute, gelöschte Übung (Sätze verweisen ins Leere), ADF, offene Einheit, kaputte Werte."""
    leer(pfad)
    c = sqlite3.connect(pfad)
    kat = lambda n: json.dumps({"name": n}, ensure_ascii=False)  # noqa: E731
    ex = [
        # (id, wger_id, name, category, custom, favorite, notes, katalog)
        (1, None, "Liegestütz", "Brust", 0, 1, "Ellbogen eng", kat("Liegestütz")),
        (2, None, "Unterarmstütz (Plank)", "Bauch", 0, 0, "", kat("Unterarmstütz (Plank)")),
        (3, 1551, "Push-Ups (wger)", "Brust", 0, 0, "", ""),  # nur über wger_id zuordenbar
        (4, 99999, "Käsekuchen-Curl mit Äpfeln & ß", "Arme", 1, 0, "Eigene Erfindung für Ärmchen", ""),
        (5, None, "Bauchroller kniend (Ab Wheel Rollout)", "Bauch", 0, 0, "", kat("Bauchroller kniend (Ab Wheel Rollout)")),
        (6, None, "Fahrradergometer / Heimtrainer", "Cardio", 0, 0, "", kat("Fahrradergometer / Heimtrainer")),
        (7, None, "Gesichtszug", "Schultern", 0, 0, "", ""),  # nur über Namen
        (8, None, "X" * 120, "Beine", 1, 0, "", ""),  # überlanger Name
        (9, None, "Wadenheben", "Waden", 1, 0, "", ""),
    ]
    for i, w, n, cat, cu, fav, notes, k in ex:
        c.execute("INSERT INTO exercises(id,wger_id,name,category,custom,favorite,notes,katalog,knee_safe,muscles,equipment) "
                  "VALUES(?,?,?,?,?,?,?,?,?,?,?)", (i, w, n, cat, cu, fav, notes, k, 1,
                                                       json.dumps(["Bizeps", "Unbekannter Muskel"], ensure_ascii=False),
                                                       json.dumps(["Kurzhanteln", "Zauberstab"], ensure_ascii=False)))
    c.execute("INSERT INTO plans(id,name,location,notes) VALUES(1,'Oberkörper A','Studio','Mo/Do')")
    c.execute("INSERT INTO plans(id,name,location) VALUES(2,'Zuhause Ganzkörper','Zuhause')")
    c.execute("INSERT INTO plans(id,name,location,notes) VALUES(3,?, 'Hotel „Alpenblick“','')", ("P" * 100,))
    items = [(1, 1, 1, 0, 3, 10, None, None, 90, ""), (2, 1, 3, 1, 4, 8, 20.5, None, 120, "langsam"),
             (3, 2, 2, 0, 3, None, None, 45, 30, ""), (4, 2, 6, 1, 1, None, None, 1200, 0, ""),
             (5, 2, 4, 2, 3, 12, 8.0, None, 60, "Ärmchen"), (6, 3, 8, 0, 0, 5, -3.0, None, 60, "kaputt")]
    c.executemany("INSERT INTO plan_items(id,plan_id,exercise_id,position,sets,reps,weight,duration_s,rest_s,note) VALUES(?,?,?,?,?,?,?,?,?,?)", items)
    c.execute("INSERT INTO sessions(id,plan_id,name,location,started,finished,note) VALUES(1,1,'Oberkörper A','Studio','2026-03-10T18:30:00','2026-03-10T19:35:00','gut')")
    c.execute("INSERT INTO sessions(id,plan_id,name,location,started,finished) VALUES(2,2,'Zuhause Ganzkörper','Zuhause','2026-03-29T23:30:00','2026-03-30T00:15:00')")
    c.execute("INSERT INTO sessions(id,plan_id,name,location,started) VALUES(3,NULL,'Freies Training','Zuhause','2026-06-01T07:00:00')")  # offen, mit erledigtem Satz
    c.execute("INSERT INTO sessions(id,plan_id,name,location,started) VALUES(4,NULL,'','Zuhause','2026-06-02T07:00:00')")  # offen, leer
    c.execute("INSERT INTO sessions(id,plan_id,name,location,started,finished) VALUES(5,NULL,'Kaputtes Datum','Zuhause','gestern','')")
    sets = [(1, 1, 1, 0, 1, 10, None, None, 1, ""), (2, 1, 1, 0, 2, 9, None, None, 1, ""), (3, 1, 3, 1, 1, 8, 20.5, None, 1, "ok"),
            (4, 1, 3, 1, 2, 8, 20.5, None, 0, ""), (5, 2, 2, 0, 1, None, None, 45, 1, ""), (6, 2, 6, 1, 1, None, None, 1200, 1, ""),
            (7, 2, 77, 2, 1, 15, 0, None, 1, "Übung wurde gelöscht"), (8, 3, 9, 0, 1, 20, None, None, 1, ""),
            (9, 3, 9, 0, 2, 20, None, None, 0, "")]
    c.executemany("INSERT INTO session_sets(id,session_id,exercise_id,position,set_no,reps,weight,duration_s,done,note) VALUES(?,?,?,?,?,?,?,?,?,?)", sets)
    c.executemany("INSERT INTO fasting_log(date,day_type,done,kcal,note) VALUES(?,?,?,?,?)",
                  [("2026-05-01", None, 1, 480, "Tee"), ("2026-05-02", "eat", None, None, ""), ("2026-05-03", "fast", 0, 900, "Geburtstag"),
                   ("kein-datum", None, 1, None, ""), ("2026-05-04", None, None, None, "")])
    c.executemany("INSERT INTO body(id,date,weight,waist,note) VALUES(?,?,?,?,?)",
                  [(1, "2026-05-01", 92.4, 101.0, "morgens"), (2, "2026-05-08", 91.8, None, ""), (3, "2026-05-15", 5.0, 700.0, "Tippfehler")])
    c.executemany("INSERT INTO settings(key,value) VALUES(?,?)", [("adf_start", "2026-05-01"), ("adf_first", "esstag"),
                                                                 ("adf_active", "1"), ("wger_import_version", "3")])
    c.commit()
    c.close()
