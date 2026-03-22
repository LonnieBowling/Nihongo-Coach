"use client";

import { useEffect, useState } from "react";
import { getScenarios } from "@/lib/api";
import type { ScenarioInfo } from "@/types";

const SCENARIO_ICONS: Record<string, string> = {
  restaurant: "🍜",
  directions: "🗺️",
  shopping: "🛍️",
  hotel: "🏨",
  greeting: "👋",
};

interface ScenarioSelectorProps {
  onSelect: (scenarioId: string) => void;
  isLoading: boolean;
}

export default function ScenarioSelector({
  onSelect,
  isLoading,
}: ScenarioSelectorProps) {
  const [scenarios, setScenarios] = useState<ScenarioInfo[]>([]);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    getScenarios()
      .then((res) => setScenarios(res.scenarios))
      .catch(() => setFetchError("Cannot connect to backend. Is the server running?"));
  }, []);

  if (fetchError) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <p className="text-red-500 mb-2">{fetchError}</p>
          <button
            onClick={() => window.location.reload()}
            className="text-sky-500 hover:text-sky-600 underline text-sm"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center h-full px-4">
      <div className="w-full max-w-md">
        <h2 className="text-2xl font-bold text-gray-800 text-center mb-2">
          Choose a Scenario
        </h2>
        <p className="text-gray-500 text-center mb-6 text-sm">
          Pick a situation to practice your Japanese conversation skills.
        </p>
        <div className="space-y-3">
          {scenarios.map((s) => (
            <button
              key={s.id}
              onClick={() => onSelect(s.id)}
              disabled={isLoading}
              className="w-full flex items-center gap-4 p-4 rounded-xl
                border border-gray-200 bg-white
                hover:border-sky-300 hover:bg-sky-50
                transition-colors duration-150
                disabled:opacity-50 disabled:cursor-not-allowed
                text-left shadow-sm"
            >
              <span className="text-3xl">{SCENARIO_ICONS[s.id] || "💬"}</span>
              <div>
                <p className="font-semibold text-gray-800">{s.name}</p>
                <p className="text-sm text-gray-500">{s.description}</p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
