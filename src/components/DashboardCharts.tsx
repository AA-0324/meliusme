import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';

// Keep chart-library imports behind the dashboard's visibility boundary.
export function CalorieChart({ chartData, maxCalories, filterDays }: {
  chartData: { day: string; calories: number }[]; maxCalories: number; filterDays: number;
}) {
  return (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 10 }} domain={[0, maxCalories]} />
                <Tooltip
                  contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '12px', padding: '8px 12px' }}
                  labelStyle={{ fontWeight: 'bold' }}
                  formatter={(value: number) => [`${value} cal`, filterDays > 7 ? 'Avg Calories' : 'Calories']}
                />
                <Bar dataKey="calories" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} animationDuration={1200} animationEasing="ease-out" />
              </BarChart>
            </ResponsiveContainer>
  );
}

export function MealTypeChart({ mealsByType }: {
  mealsByType: { name: string; value: number; color: string }[];
}) {
  return (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={mealsByType} cx="50%" cy="50%" innerRadius={30} outerRadius={55} paddingAngle={0} strokeWidth={0} dataKey="value" animationDuration={1200} animationEasing="ease-out">
                        {mealsByType.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} stroke="none" />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '12px', padding: '8px 12px' }}
                        formatter={(value: number) => [`${value} cal`, '']}
                      />
                    </PieChart>
                  </ResponsiveContainer>
  );
}
