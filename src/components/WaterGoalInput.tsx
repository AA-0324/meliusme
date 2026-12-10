import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cupsToVolume, volumeToCups, roundWater, type WaterUnit } from '@/lib/water';

interface Props {
  value: string;
  unit: WaterUnit;
  onChange: (value: string) => void;
  onUnitChange: (unit: WaterUnit) => void;
  showCups?: boolean;
}
export function WaterGoalInput({ value, unit, onChange, onUnitChange, showCups }: Props) {
  return <div className="space-y-3">
    <div className="flex items-center justify-between gap-2">
      <Label htmlFor="water-goal">Water Goal</Label>
      <select aria-label="Water units" value={unit} className="rounded-lg bg-secondary text-foreground text-sm p-2" onChange={e => {
        const next = e.target.value as WaterUnit;
        if (value.trim() && Number.isFinite(Number(value))) onChange(String(roundWater(cupsToVolume(volumeToCups(Number(value), unit), next))));
        onUnitChange(next);
      }}>
        <option value="liters">Liters</option><option value="gallons">US gallons</option>
      </select>
    </div>
    <Input id="water-goal" type="number" inputMode="decimal" min="0" step="any" value={value} onChange={e => onChange(e.target.value)} className="h-11 rounded-xl bg-secondary border-0" />
    {showCups && <div className="grid grid-cols-3 gap-2">{[6, 8, 10].map(cups => <button type="button" key={cups} onClick={() => onChange(String(roundWater(cupsToVolume(cups, unit))))} className={`rounded-xl py-3 text-sm font-semibold border ${Math.abs(volumeToCups(Number(value), unit) - cups) < 0.001 ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-secondary'}`}>{cups} cups</button>)}</div>}
    <p className="text-xs text-muted-foreground">1 cup = 250 mL</p>
  </div>;
}