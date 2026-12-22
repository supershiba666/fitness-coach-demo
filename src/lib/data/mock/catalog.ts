/** 假資料用的動作清單與文字。全部虛構。 */

type ExerciseTemplate =
  | { name: string; kind: "kg"; start: number; step: number }
  | { name: string; kind: "bodyweight" }
  | { name: string; kind: "other"; texts: readonly string[]; timed?: boolean };

const kg = (name: string, start: number, step = 2.5): ExerciseTemplate => ({ name, kind: "kg", start, step });
const body = (name: string): ExerciseTemplate => ({ name, kind: "bodyweight" });
const other = (name: string, texts: readonly string[], timed = false): ExerciseTemplate => ({
  name,
  kind: "other",
  texts,
  timed,
});

const HOLD = ["20 秒", "30 秒", "45 秒"];

export const EXERCISE_TEMPLATES: readonly ExerciseTemplate[] = [
  kg("槓鈴深蹲", 40),
  kg("高腳杯深蹲", 12, 2),
  kg("前蹲舉", 30),
  kg("保加利亞分腿蹲", 8, 2),
  kg("弓箭步", 8, 2),
  kg("腿推", 80, 5),
  kg("腿部伸展", 25),
  kg("腿後勾", 20),
  kg("硬舉", 50),
  kg("羅馬尼亞硬舉", 40),
  kg("六角槓硬舉", 50),
  kg("臀推", 50, 5),
  body("臀橋"),
  body("登階"),
  body("提踵"),
  other("側向走", ["黃色彈力帶", "紅色彈力帶", "綠色彈力帶"]),
  kg("臥推", 30),
  kg("上斜臥推", 25),
  kg("啞鈴臥推", 10, 2),
  body("伏地挺身"),
  kg("肩推", 20),
  kg("啞鈴肩推", 6, 1),
  kg("側平舉", 3, 0.5),
  kg("臉拉", 10),
  body("引體向上"),
  kg("滑輪下拉", 30),
  kg("坐姿划船", 30),
  kg("單臂啞鈴划船", 12, 2),
  kg("槓鈴划船", 30),
  kg("二頭彎舉", 6, 1),
  kg("三頭下壓", 12.5),
  body("雙槓撐體"),
  other("棒式", HOLD, true),
  other("側棒式", HOLD, true),
  body("死蟲式"),
  body("鳥狗式"),
  body("俄羅斯轉體"),
  other("農夫走路", ["20 公尺", "30 公尺", "40 公尺"], true),
  kg("壺鈴擺盪", 12, 4),
  other("戰繩", HOLD, true),
];

export const NOTES = [
  "狀況良好，動作穩定。",
  "深蹲膝蓋方向穩定，下次可加重。",
  "右肩緊，減少推的動作。",
  "睡眠不足，強度略降。",
  "核心控制有進步。",
  "最後一組速度變慢，重量先維持。",
  "熱身時髖部較緊，多做一組活動度。",
  "呼吸節奏比上次好。",
  "左右力量差距縮小。",
  "",
  "",
] as const;

export const ASSESSMENTS = [
  "肩關節活動度右側較小。深蹲時重心偏左。",
  "深蹲深度比上次改善，右肩活動度仍較小。",
  "單腳站立左側較不穩，需加強臀中肌控制。",
  "髖關節屈曲角度增加，硬舉起始姿勢較容易維持中立。",
  "過頭舉手時肋骨外翻，先練習呼吸與核心控制。",
  "踝關節活動度左右接近，深蹲時腳跟不再離地。",
  "站姿骨盆略前傾，伏地挺身時腰部容易下沉。",
  "胸椎旋轉兩側對稱，划船時肩胛後收穩定。",
] as const;
