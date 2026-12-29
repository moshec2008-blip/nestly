"use client";

import SimpleShell from "@/components/simple/SimpleShell";
import TasksScreen from "@/components/simple/TasksScreen";

export default function Page() {
  return (
    <SimpleShell title="משימות ותורים" tour="tasks" wide>
      <TasksScreen />
    </SimpleShell>
  );
}
