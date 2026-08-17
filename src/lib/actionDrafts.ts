"use client";

import { createScopedStorageService } from "@/lib/scopedStorageService";

// טיוטות פעולה: מסמך סרוק מציע פעולה (הוצאה/משימה), המודול היעד פותח
// טופס ממולא מראש — והמשתמש תמיד מאשר לפני שמשהו נשמר.

const financeDraftKey = "nestly-draft-finance";
const taskDraftKey = "nestly-draft-task";
const scopedStorage = createScopedStorageService();

export type FinanceDraft = {
  title: string;
  category: string;
  amount?: number;
  date?: string;
  reminderDate?: string;
};

export type TaskDraft = {
  title: string;
  description?: string;
  dueDate?: string;
};

function writeDraft(key: string, value: unknown) {
  try {
    scopedStorage.write(key, value);
  } catch {
    // אין אחסון זמין — הפעולה פשוט תיפתח בלי מילוי מראש.
  }
}

function consumeDraft<T>(key: string): T | null {
  try {
    const rawValue = scopedStorage.read(key, "", (value): value is string => typeof value === "string");

    if (!rawValue) {
      return null;
    }

    scopedStorage.remove(key);
    return JSON.parse(rawValue) as T;
  } catch {
    return null;
  }
}

export function setFinanceDraft(draft: FinanceDraft) {
  writeDraft(financeDraftKey, draft);
}

export function consumeFinanceDraft() {
  return consumeDraft<FinanceDraft>(financeDraftKey);
}

export function setTaskDraft(draft: TaskDraft) {
  writeDraft(taskDraftKey, draft);
}

export function consumeTaskDraft() {
  return consumeDraft<TaskDraft>(taskDraftKey);
}
