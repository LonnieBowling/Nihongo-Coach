"use client";

const SPEED_OPTIONS = [0.5, 0.8, 1.0, 1.2];

interface SettingsPanelProps {
  speed: number;
  onSpeedChange: (speed: number) => void;
}

export default function SettingsPanel({
  speed,
  onSpeedChange,
}: SettingsPanelProps) {
  return (
    <div className="border-t border-gray-200 bg-gray-50 px-4 py-2 flex items-center gap-4 text-sm">
      <div className="flex items-center gap-2">
        <span className="text-gray-500">Speed:</span>
        <div className="flex gap-1">
          {SPEED_OPTIONS.map((s) => (
            <button
              key={s}
              onClick={() => onSpeedChange(s)}
              className={`px-2 py-0.5 rounded text-xs font-medium transition-colors
                ${
                  speed === s
                    ? "bg-sky-500 text-white"
                    : "bg-white text-gray-600 border border-gray-300 hover:bg-gray-100"
                }`}
            >
              {s}x
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-gray-500">Level:</span>
        <span className="px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-700">
          Beginner
        </span>
      </div>
    </div>
  );
}
