CREATE TABLE trips (id TEXT PRIMARY KEY, name TEXT NOT NULL, goal INTEGER NOT NULL, created TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE people (trip TEXT NOT NULL REFERENCES trips(id), id TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY(trip,id), UNIQUE(trip,name));
--> statement-breakpoint
CREATE TABLE events (seq INTEGER PRIMARY KEY AUTOINCREMENT, trip TEXT NOT NULL REFERENCES trips(id), id TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, amount INTEGER NOT NULL, person TEXT NOT NULL, others TEXT NOT NULL, day TEXT NOT NULL, month TEXT NOT NULL, slip BLOB, UNIQUE(trip,id));
--> statement-breakpoint
CREATE INDEX events_in_trip ON events(trip,seq);
