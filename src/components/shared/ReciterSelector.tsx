import { Headphones } from 'lucide-react';
import { useAudio } from '../../context/AudioContext';

export function ReciterSelector({
  compact = false,
  className = '',
}: {
  compact?: boolean;
  className?: string;
}) {
  const { reciters, activeReciterId, switchReciter } = useAudio();

  if (reciters.length === 0) return null;

  return (
    <label
      className={`inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 ${
        compact ? 'min-h-[34px] text-xs' : 'min-h-[38px] text-xs sm:text-sm'
      } text-[var(--text-primary)] hover:border-[var(--accent)] ${className}`}
      title="เปลี่ยนนักอ่าน (Reciter)"
    >
      <Headphones className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
      <select
        aria-label="เลือกนักอ่านอัลกุรอาน"
        value={activeReciterId}
        onChange={(e) => switchReciter(e.target.value)}
        className="max-w-[190px] sm:max-w-[230px] cursor-pointer truncate bg-transparent font-medium text-[var(--text-primary)] focus:outline-none"
      >
        {reciters.map((r) => (
          <option key={r.id} value={r.id}>
            {r.nameTh} ({r.mode === 'ayah' ? 'รายอายะฮ์' : 'รายซูเราะฮ์'})
          </option>
        ))}
      </select>
    </label>
  );
}
