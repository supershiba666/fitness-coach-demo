import type { Exercise, PrescriptionInput, Profile, SessionRecord, Trainee } from "@/lib/domain/schemas";
import { ASSESSMENTS, EXERCISE_TEMPLATES, NOTES } from "./catalog";
import { demoPhotoPath } from "./photos";
import { createRandom, type Random } from "./random";

/** 最新一筆假紀錄的日期。固定不變，展示內容才不會隨日期改變。 */
export const LATEST_SESSION_DATE = "2026-12-21";
export const COACH_COUNT = 30;
export const TRAINEE_COUNT = 1000;
const LIGHT_TRAINEE_COUNT = 300;

/** 紀錄較多的 20 位學員 */
export const RICH_TRAINEE_NOS = [
  7, 18, 42, 66, 103, 128, 155, 209, 236, 291, 317, 388, 450, 512, 583, 624, 701, 777, 846, 960,
] as const;

export const ADMIN_ID = "profile-admin";
export const VIEWER_ID = "profile-viewer";
export const coachId = (no: number) => `profile-coach-${String(no).padStart(2, "0")}`;
export const traineeId = (no: number) => `trainee-${no}`;

export type SeedData = {
  profiles: Profile[];
  trainees: Trainee[];
  exercises: Exercise[];
  sessions: SessionRecord[];
};

/** 291 號有幾筆紀錄後來由其他人修改，用來展示「最後修改」。時間是台北時間。 */
const REVISIONS = [
  { traineeNo: 291, date: "2026-12-21", updatedBy: ADMIN_ID, revisedOn: "2026-12-22", hour: 10, minute: 15 },
  { traineeNo: 291, date: "2026-12-14", updatedBy: coachId(7), revisedOn: "2026-12-15", hour: 9, minute: 20 },
  { traineeNo: 291, date: "2026-11-22", updatedBy: coachId(12), revisedOn: "2026-11-23", hour: 18, minute: 40 },
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** 台北時間某天幾點幾分，轉成 UTC 的時間字串 */
function taipeiTime(date: string, hour: number, minute: number): string {
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return new Date(`${date}T${hh}:${mm}:00+08:00`).toISOString();
}

function applyRevision(session: SessionRecord): SessionRecord {
  const revision = REVISIONS.find(
    ({ traineeNo, date }) => session.trainee_id === traineeId(traineeNo) && session.trained_on === date,
  );
  if (!revision) return session;
  const { updatedBy, revisedOn, hour, minute } = revision;
  return { ...session, updated_by: updatedBy, updated_at: taipeiTime(revisedOn, hour, minute) };
}

/** progress 是這位學員的第幾筆紀錄，重量隨著增加 */
function buildPrescriptions(random: Random, exerciseIndex: number, progress: number): PrescriptionInput[] {
  const template = EXERCISE_TEMPLATES[exerciseIndex]!;
  const rpe = random.chance(0.4) ? random.int(12, 18) / 2 : null;
  const reps = random.pick([6, 8, 10, 12, 15]);
  const sets = random.int(2, 4);

  switch (template.kind) {
    case "kg": {
      const weight = template.start + template.step * (Math.floor(progress / 6) + random.int(0, 2));
      const first = { intensity_type: "kg", intensity_value: weight, intensity_text: null, reps, sets, rpe } as const;
      if (!random.chance(0.2)) return [first];
      // 重量有變化時多一筆，例如 60kg×10×2、65kg×8×1
      return [first, { ...first, intensity_value: weight + template.step, reps: Math.max(reps - 2, 1), sets: 1 }];
    }
    case "bodyweight":
      return [{ intensity_type: "bodyweight", intensity_value: null, intensity_text: null, reps, sets, rpe }];
    case "other":
      return [
        {
          intensity_type: "other",
          intensity_value: null,
          intensity_text: random.pick(template.texts),
          reps: template.timed ? 1 : reps,
          sets,
          rpe,
        },
      ];
  }
}

type SessionPlan = {
  traineeNo: number;
  coachNo: number;
  classNo: number;
  date: string;
  progress: number;
  hasAssessment: boolean;
};

function buildSession(random: Random, plan: SessionPlan): SessionRecord {
  const id = `session-${plan.traineeNo}-${plan.progress + 1}`;
  const coach = coachId(plan.coachNo);
  const createdAt = taipeiTime(plan.date, random.int(8, 20), random.int(0, 59));

  const exerciseIndexes = random.sample(
    EXERCISE_TEMPLATES.map((_, index) => index),
    random.int(4, 6),
  );
  const exercises = exerciseIndexes.map((exerciseIndex, position) => {
    const sessionExerciseId = `${id}-exercise-${position}`;
    return {
      id: sessionExerciseId,
      session_id: id,
      exercise_id: `exercise-${exerciseIndex + 1}`,
      position,
      prescriptions: buildPrescriptions(random, exerciseIndex, plan.progress).map((prescription, index) => ({
        ...prescription,
        id: `${sessionExerciseId}-prescription-${index}`,
        session_exercise_id: sessionExerciseId,
        position: index,
      })),
    };
  });

  const photoCount = plan.hasAssessment ? random.int(1, 3) : 0;
  const photos = Array.from({ length: photoCount }, (_, index) => ({
    id: `${id}-photo-${index}`,
    session_id: id,
    storage_path: demoPhotoPath(index, random.int(-6, 6)),
    uploaded_by: coach,
    created_at: createdAt,
  }));

  return {
    id,
    trainee_id: traineeId(plan.traineeNo),
    coach_id: coach,
    trained_on: plan.date,
    class_no: plan.classNo,
    note: random.pick(NOTES),
    assessment_text: plan.hasAssessment ? random.pick(ASSESSMENTS) : "",
    created_by: coach,
    updated_by: coach,
    created_at: createdAt,
    updated_at: createdAt,
    deleted_at: null,
    exercises,
    photos,
  };
}

function buildTraineeSessions(traineeNo: number, isRich: boolean): SessionRecord[] {
  // 每位學員有自己的種子，調整其中一位不會影響其他人。
  const random = createRandom(traineeNo * 7919);
  const mainCoach = traineeNo === 291 ? 3 : random.int(1, COACH_COUNT);
  const count = isRich ? random.int(30, 40) : random.int(1, 5);
  // 部分舊學員先前已有紙本紀錄，次數不從 1 開始。
  const paperClasses = random.chance(0.3) ? random.int(5, 30) : 0;

  // 由最近一次往回推，每次間隔 2 到 5 天。
  let date = shiftDate(LATEST_SESSION_DATE, traineeNo === 291 ? 0 : -random.int(0, isRich ? 6 : 60));
  const dates: string[] = [];
  for (let i = 0; i < count; i++) {
    dates.unshift(date);
    date = shiftDate(date, -random.int(2, 5));
  }

  // 學員每次上課可能是不同教練：約一半由主要教練，其餘由另外幾位輪流。
  // 用另一組亂數，調整教練時不會改變課表內容。
  const coachRandom = createRandom(traineeNo * 104729);
  const otherCoaches = Array.from({ length: 3 }, () => coachRandom.int(1, COACH_COUNT));

  return dates.map((trainedOn, index) =>
    buildSession(random, {
      traineeNo,
      coachNo: random.chance(0.15)
        ? random.int(1, COACH_COUNT)
        : coachRandom.chance(0.4)
          ? coachRandom.pick(otherCoaches)
          : mainCoach,
      classNo: paperClasses + index + 1,
      date: trainedOn,
      progress: index,
      hasAssessment: isRich && index % 3 === 0,
    }),
  );
}

export function buildSeed(): SeedData {
  const profiles: Profile[] = [
    { id: ADMIN_ID, display_name: "管理者", role: "admin", is_active: true },
    ...Array.from({ length: COACH_COUNT }, (_, index): Profile => {
      const no = index + 1;
      return { id: coachId(no), display_name: `教練 ${String(no).padStart(2, "0")}`, role: "coach", is_active: true };
    }),
    { id: VIEWER_ID, display_name: "唯讀人員", role: "viewer", is_active: true },
  ];

  const trainees = Array.from({ length: TRAINEE_COUNT }, (_, index): Trainee => {
    const no = index + 1;
    return { id: traineeId(no), trainee_no: no, is_active: true, created_at: "2025-01-01T00:00:00.000Z" };
  });

  const exercises = EXERCISE_TEMPLATES.map((template, index): Exercise => {
    return { id: `exercise-${index + 1}`, name: template.name, is_active: true };
  });

  const rich = new Set<number>(RICH_TRAINEE_NOS);
  const others = trainees.map((trainee) => trainee.trainee_no).filter((no) => !rich.has(no));
  const light = createRandom(20261222).sample(others, LIGHT_TRAINEE_COUNT);

  const sessions = [
    ...RICH_TRAINEE_NOS.flatMap((no) => buildTraineeSessions(no, true)),
    ...light.flatMap((no) => buildTraineeSessions(no, false)),
  ].map(applyRevision);

  return { profiles, trainees, exercises, sessions };
}
