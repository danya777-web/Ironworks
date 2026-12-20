-- Ironworks initial schema (PostgreSQL).
-- Constraints protect data integrity in the database itself, in addition to
-- validation in the application layer. Weights are always stored in kilograms.

-- ---------- Users ----------
CREATE TABLE users (
  id             SERIAL PRIMARY KEY,
  email          TEXT        NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
  display_name   TEXT        NOT NULL CHECK (length(display_name) BETWEEN 2 AND 50),
  password_hash  TEXT        NOT NULL,
  role           TEXT        NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  is_blocked     BOOLEAN     NOT NULL DEFAULT false,
  unit           TEXT        NOT NULL DEFAULT 'kg' CHECK (unit IN ('kg', 'lb')),
  bar_weight_kg  NUMERIC(5,2) NOT NULL DEFAULT 20 CHECK (bar_weight_kg BETWEEN 0 AND 50),
  bodyweight_kg  NUMERIC(5,2) CHECK (bodyweight_kg IS NULL OR bodyweight_kg BETWEEN 20 AND 400),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at  TIMESTAMPTZ
);
CREATE UNIQUE INDEX users_email_lower ON users (lower(email));

-- ---------- Exercise library (synced from the wger API) ----------
CREATE TABLE categories (
  id       SERIAL PRIMARY KEY,
  wger_id  INTEGER UNIQUE,
  name     TEXT NOT NULL UNIQUE
);

CREATE TABLE muscles (
  id       SERIAL PRIMARY KEY,
  wger_id  INTEGER UNIQUE,
  name     TEXT    NOT NULL UNIQUE,   -- plain English name, e.g. "Chest"
  latin    TEXT,
  is_front BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE equipment (
  id       SERIAL PRIMARY KEY,
  wger_id  INTEGER UNIQUE,
  name     TEXT NOT NULL UNIQUE
);

CREATE TABLE exercises (
  id            SERIAL PRIMARY KEY,
  wger_id       INTEGER UNIQUE,                       -- NULL for custom exercises
  source        TEXT    NOT NULL DEFAULT 'wger' CHECK (source IN ('wger', 'custom')),
  owner_id      INTEGER REFERENCES users(id) ON DELETE CASCADE,  -- only for custom exercises
  name          TEXT    NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  slug          TEXT    NOT NULL UNIQUE,
  category_id   INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  description   TEXT    NOT NULL DEFAULT '',
  image_url     TEXT,
  image_author  TEXT,
  license_name  TEXT,
  license_url   TEXT,
  license_author TEXT,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((source = 'custom') = (owner_id IS NOT NULL)),
  CHECK ((source = 'wger') = (wger_id IS NOT NULL))
);
CREATE INDEX exercises_name_lower ON exercises (lower(name));
CREATE INDEX exercises_category ON exercises (category_id);

CREATE TABLE exercise_muscles (
  exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  muscle_id   INTEGER NOT NULL REFERENCES muscles(id) ON DELETE CASCADE,
  is_primary  BOOLEAN NOT NULL,
  PRIMARY KEY (exercise_id, muscle_id)
);
CREATE INDEX exercise_muscles_muscle ON exercise_muscles (muscle_id);

CREATE TABLE exercise_equipment (
  exercise_id  INTEGER NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  PRIMARY KEY (exercise_id, equipment_id)
);

-- ---------- Routines (workout templates) ----------
CREATE TABLE routines (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT    NOT NULL CHECK (length(title) BETWEEN 2 AND 80),
  slug        TEXT    NOT NULL UNIQUE,
  description TEXT    NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
  is_public   BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX routines_user ON routines (user_id);

CREATE TABLE routine_exercises (
  id           SERIAL PRIMARY KEY,
  routine_id   INTEGER  NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
  exercise_id  INTEGER  NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  position     INTEGER  NOT NULL DEFAULT 0,
  target_sets  SMALLINT NOT NULL DEFAULT 3 CHECK (target_sets BETWEEN 1 AND 20),
  reps_min     SMALLINT NOT NULL DEFAULT 8 CHECK (reps_min BETWEEN 1 AND 100),
  reps_max     SMALLINT NOT NULL DEFAULT 12 CHECK (reps_max BETWEEN 1 AND 100),
  rest_seconds SMALLINT NOT NULL DEFAULT 90 CHECK (rest_seconds BETWEEN 0 AND 900),
  notes        TEXT     NOT NULL DEFAULT '' CHECK (length(notes) <= 300),
  CHECK (reps_max >= reps_min)
);
CREATE INDEX routine_exercises_routine ON routine_exercises (routine_id, position);

-- ---------- Workouts (training sessions) ----------
CREATE TABLE workouts (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  routine_id  INTEGER REFERENCES routines(id) ON DELETE SET NULL,
  title       TEXT    NOT NULL CHECK (length(title) BETWEEN 2 AND 80),
  notes       TEXT    NOT NULL DEFAULT '' CHECK (length(notes) <= 1000),
  started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ,
  CHECK (finished_at IS NULL OR finished_at >= started_at)
);
CREATE INDEX workouts_user_started ON workouts (user_id, started_at DESC);
-- A user can have at most one unfinished workout.
CREATE UNIQUE INDEX workouts_one_active ON workouts (user_id) WHERE finished_at IS NULL;

CREATE TABLE workout_exercises (
  id          SERIAL PRIMARY KEY,
  workout_id  INTEGER NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE RESTRICT,
  position    INTEGER NOT NULL DEFAULT 0,
  rest_seconds SMALLINT NOT NULL DEFAULT 90 CHECK (rest_seconds BETWEEN 0 AND 900),
  target_sets SMALLINT CHECK (target_sets IS NULL OR target_sets BETWEEN 1 AND 20),
  reps_min    SMALLINT,
  reps_max    SMALLINT
);
CREATE INDEX workout_exercises_workout ON workout_exercises (workout_id, position);
CREATE INDEX workout_exercises_exercise ON workout_exercises (exercise_id);

CREATE TABLE workout_sets (
  id                  SERIAL PRIMARY KEY,
  workout_exercise_id INTEGER  NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
  set_number          SMALLINT NOT NULL CHECK (set_number BETWEEN 1 AND 50),
  weight_kg           NUMERIC(6,2) NOT NULL CHECK (weight_kg BETWEEN 0 AND 1000),
  reps                SMALLINT NOT NULL CHECK (reps BETWEEN 1 AND 100),
  rpe                 NUMERIC(3,1) CHECK (rpe IS NULL OR rpe BETWEEN 5 AND 10),
  is_warmup           BOOLEAN  NOT NULL DEFAULT false,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX workout_sets_we ON workout_sets (workout_exercise_id, set_number);

-- ---------- Personal records, goals, notifications ----------
CREATE TABLE personal_records (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  kind        TEXT    NOT NULL CHECK (kind IN ('e1rm', 'weight')),
  value_kg    NUMERIC(7,2) NOT NULL,
  weight_kg   NUMERIC(6,2) NOT NULL,
  reps        SMALLINT NOT NULL,
  set_id      INTEGER REFERENCES workout_sets(id) ON DELETE SET NULL,
  achieved_at TIMESTAMPTZ NOT NULL,
  UNIQUE (user_id, exercise_id, kind)
);

CREATE TABLE goals (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  target_kg   NUMERIC(6,2) NOT NULL CHECK (target_kg BETWEEN 1 AND 1000),
  target_date DATE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  achieved_at TIMESTAMPTZ
);
CREATE INDEX goals_user ON goals (user_id);

CREATE TABLE notifications (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT    NOT NULL CHECK (kind IN ('welcome', 'pr', 'goal', 'system')),
  title      TEXT    NOT NULL CHECK (length(title) <= 120),
  body       TEXT    NOT NULL DEFAULT '' CHECK (length(body) <= 500),
  link       TEXT,
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user ON notifications (user_id, created_at DESC);

-- ---------- Operations ----------
CREATE TABLE api_sync_log (
  id           SERIAL PRIMARY KEY,
  started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at  TIMESTAMPTZ,
  status       TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'success', 'failed')),
  exercises    INTEGER NOT NULL DEFAULT 0,
  message      TEXT NOT NULL DEFAULT '',
  triggered_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);

-- Server-side sessions (see src/db/session-store.js)
CREATE TABLE sessions (
  sid     TEXT PRIMARY KEY,
  sess    JSONB NOT NULL,
  expire  TIMESTAMPTZ NOT NULL
);
CREATE INDEX sessions_expire ON sessions (expire);
