"use client";

import { useMemo, useState } from "react";
import { data, listAll } from "@/lib/data";
import type { Exercise, Profile } from "@/lib/domain/schemas";

/** 顯示課表需要的名稱，以及目前使用者 */
export type Catalog = {
  actor: Profile;
  profiles: Profile[];
  exercises: Exercise[];
  profileName: (id: string) => string;
  exerciseName: (id: string) => string;
  /** 填寫時新增了動作，讓畫面立刻查得到名稱 */
  addExercise: (exercise: Exercise) => void;
};

export type CatalogData = Pick<Catalog, "actor" | "profiles" | "exercises">;

export async function loadCatalog(): Promise<CatalogData> {
  const [actor, profiles, exercises] = await Promise.all([
    data.getCurrentProfile(),
    listAll((page) => data.listProfiles(page)),
    listAll((page) => data.listExercises(page)),
  ]);
  return { actor, profiles, exercises };
}

/** 目錄加上這次填寫時新增的動作 */
export function useCatalog(catalogData: CatalogData): Catalog {
  const [added, setAdded] = useState<Exercise[]>([]);
  return useMemo(
    () =>
      buildCatalog({ ...catalogData, exercises: [...catalogData.exercises, ...added] }, (exercise) =>
        setAdded((list) => [...list, exercise]),
      ),
    [catalogData, added],
  );
}

function buildCatalog({ actor, profiles, exercises }: CatalogData, addExercise: Catalog["addExercise"]): Catalog {
  const profileNames = new Map(profiles.map((profile) => [profile.id, profile.display_name]));
  const exerciseNames = new Map(exercises.map((exercise) => [exercise.id, exercise.name]));
  return {
    actor,
    profiles,
    exercises,
    addExercise,
    profileName: (id) => profileNames.get(id) ?? "不明帳號",
    exerciseName: (id) => exerciseNames.get(id) ?? "不明動作",
  };
}
