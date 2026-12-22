import type { Exercise, SessionRecord } from "./schemas";

export type ExerciseOption = Exercise & {
  /** 這位學員最近一次做的日期；沒做過是 null */
  last_trained_on: string | null;
};

/** 常用的排前面：先看這位學員做過幾次，再看全部學員做過幾次，最後依名稱。 */
export function rankExercises(exercises: Exercise[], sessions: SessionRecord[], traineeId: string): ExerciseOption[] {
  const own = new Map<string, number>();
  const everyone = new Map<string, number>();
  const lastTrainedOn = new Map<string, string>();
  for (const session of sessions) {
    for (const id of new Set(session.exercises.map((row) => row.exercise_id))) {
      everyone.set(id, (everyone.get(id) ?? 0) + 1);
      if (session.trainee_id !== traineeId) continue;
      own.set(id, (own.get(id) ?? 0) + 1);
      if (session.trained_on > (lastTrainedOn.get(id) ?? "")) lastTrainedOn.set(id, session.trained_on);
    }
  }
  const byCount = (counts: Map<string, number>, a: Exercise, b: Exercise) =>
    (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0);
  return exercises
    .map((exercise) => ({ ...exercise, last_trained_on: lastTrainedOn.get(exercise.id) ?? null }))
    .sort((a, b) => byCount(own, a, b) || byCount(everyone, a, b) || a.name.localeCompare(b.name, "zh-Hant"));
}
