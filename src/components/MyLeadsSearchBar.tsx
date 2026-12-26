import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Colors, FontSize, Radius, Shadow, Spacing } from '@/theme';
import { useTheme } from '@/contexts/ThemeContext';
import {
  formatLeadResultCount,
  localDateKey,
  parseLocalDateKey,
  type MyLeadsDateFilter,
  type MyLeadsDatePreset,
} from '@/lib/myLeadsSearch';

const DATE_PRESETS: { id: MyLeadsDatePreset; label: string }[] = [
  { id: 'any', label: 'Any time' },
  { id: 'today', label: 'Today' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'custom', label: 'Custom' },
];

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function formatChipDate(key: string): string {
  const date = parseLocalDateKey(key);
  if (!date) return key;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function customLabel(filter: MyLeadsDateFilter): string {
  if (filter.kind !== 'custom') return 'Custom';
  if (filter.start === filter.end) return formatChipDate(filter.start);
  return `${formatChipDate(filter.start)} – ${formatChipDate(filter.end)}`;
}

export function MyLeadsSearchBar({
  query,
  onQueryChange,
  onClearQuery,
  dateFilter,
  onDateFilterChange,
  matchedCount,
  totalCount,
  filterActive,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  onClearQuery: () => void;
  dateFilter: MyLeadsDateFilter;
  onDateFilterChange: (filter: MyLeadsDateFilter) => void;
  matchedCount: number;
  totalCount: number;
  filterActive: boolean;
}) {
  const { mode } = useTheme();
  const styles = useMemo(makeStyles, [mode]);
  const [pickerOpen, setPickerOpen] = useState(false);

  function selectPreset(preset: MyLeadsDatePreset) {
    if (preset === 'custom') {
      setPickerOpen(true);
      return;
    }
    onDateFilterChange({ kind: preset });
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.searchRow}>
        <TextInput
          value={query}
          onChangeText={onQueryChange}
          placeholder="Search by Job ID, ZIP, city or phone"
          placeholderTextColor={Colors.placeholder}
          selectionColor={Colors.orange}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          returnKeyType="search"
          accessibilityLabel="Search purchased leads"
          style={styles.input}
        />
        {query.length > 0 ? (
          <TouchableOpacity
            onPress={onClearQuery}
            style={styles.clearBtn}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.clearBtnText}>×</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.chipRow}
      >
        {DATE_PRESETS.map((preset) => {
          const active = dateFilter.kind === preset.id;
          const label = preset.id === 'custom' ? customLabel(dateFilter) : preset.label;
          return (
            <TouchableOpacity
              key={preset.id}
              onPress={() => selectPreset(preset.id)}
              style={[styles.chip, active && styles.chipActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={preset.label}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {filterActive ? (
        <Text style={styles.count}>{formatLeadResultCount(matchedCount, totalCount)}</Text>
      ) : null}

      <CustomDateRangeModal
        visible={pickerOpen}
        initial={dateFilter.kind === 'custom' ? dateFilter : null}
        onClose={() => setPickerOpen(false)}
        onApply={(start, end) => {
          onDateFilterChange({ kind: 'custom', start, end });
          setPickerOpen(false);
        }}
      />
    </View>
  );
}

function CustomDateRangeModal({
  visible,
  initial,
  onClose,
  onApply,
}: {
  visible: boolean;
  initial: { start: string; end: string } | null;
  onClose: () => void;
  onApply: (start: string, end: string) => void;
}) {
  const { mode } = useTheme();
  const styles = useMemo(makeStyles, [mode]);
  const today = useMemo(() => new Date(), [visible]);
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [start, setStart] = useState<string | null>(initial?.start ?? null);
  const [end, setEnd] = useState<string | null>(initial?.end ?? null);

  useEffect(() => {
    if (!visible) return;
    const anchor = parseLocalDateKey(initial?.start ?? '') ?? new Date();
    setMonth(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
    setStart(initial?.start ?? null);
    setEnd(initial?.end ?? null);
  }, [visible, initial]);

  const cells = useMemo(() => monthCells(month), [month]);
  const monthLabel = month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  function pickDay(key: string) {
    if (!start || (start && end)) {
      setStart(key);
      setEnd(null);
      return;
    }
    if (key < start) {
      setEnd(start);
      setStart(key);
      return;
    }
    setEnd(key);
  }

  const canApply = !!start;
  const rangeStart = start;
  const rangeEnd = end ?? start;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Text style={styles.sheetTitle}>Custom date</Text>
          <Text style={styles.sheetHint}>Pick one day, or a start day and an end day.</Text>

          <View style={styles.monthHead}>
            <TouchableOpacity
              onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
              accessibilityRole="button"
              accessibilityLabel="Previous month"
              style={styles.monthNav}
            >
              <Text style={styles.monthNavText}>‹</Text>
            </TouchableOpacity>
            <Text style={styles.monthLabel}>{monthLabel}</Text>
            <TouchableOpacity
              onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
              accessibilityRole="button"
              accessibilityLabel="Next month"
              style={styles.monthNav}
            >
              <Text style={styles.monthNavText}>›</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.weekRow}>
            {WEEKDAYS.map((day) => (
              <Text key={day} style={styles.weekday}>{day}</Text>
            ))}
          </View>
          <View style={styles.grid}>
            {cells.map((cell, index) => {
              if (!cell) return <View key={`empty-${index}`} style={styles.dayCell} />;
              const selected = !!rangeStart && !!rangeEnd && cell >= rangeStart && cell <= rangeEnd;
              const edge = cell === rangeStart || cell === rangeEnd;
              return (
                <TouchableOpacity
                  key={cell}
                  onPress={() => pickDay(cell)}
                  style={[styles.dayCell, selected && styles.daySelected, edge && styles.dayEdge]}
                  accessibilityRole="button"
                  accessibilityLabel={cell}
                >
                  <Text style={[styles.dayText, selected && styles.dayTextSelected]}>
                    {Number(cell.slice(-2))}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.sheetActions}>
            <TouchableOpacity onPress={onClose} style={styles.sheetBtn} accessibilityRole="button">
              <Text style={styles.sheetBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                if (!start) return;
                onApply(start, end ?? start);
              }}
              disabled={!canApply}
              style={[styles.sheetBtn, styles.sheetBtnPrimary, !canApply && { opacity: 0.5 }]}
              accessibilityRole="button"
            >
              <Text style={styles.sheetBtnPrimaryText}>Apply</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function monthCells(month: Date): (string | null)[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (string | null)[] = [];
  for (let i = 0; i < first.getDay(); i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(localDateKey(new Date(month.getFullYear(), month.getMonth(), day)));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

const makeStyles = () => StyleSheet.create({
  wrap: {
    backgroundColor: Colors.panel,
    borderColor: Colors.borderOrange,
    borderWidth: 2,
    borderRadius: Radius.lg,
    padding: Spacing.sm,
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
    ...Shadow.card,
    shadowColor: Colors.glowColor,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.panel2,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.sm,
  },
  input: {
    flex: 1,
    paddingVertical: Spacing.sm + 2,
    fontSize: FontSize.sm,
    color: Colors.foreground,
  },
  clearBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.panel3,
  },
  clearBtnText: {
    color: Colors.foreground,
    fontSize: 20,
    lineHeight: 22,
    fontWeight: '700',
  },
  chipRow: {
    flexDirection: 'row',
    gap: 6,
    paddingRight: 4,
  },
  chip: {
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.panel2,
    borderRadius: Radius.full,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipActive: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  chipText: {
    color: Colors.muted,
    fontSize: FontSize.xs,
    fontWeight: '800',
  },
  chipTextActive: {
    color: '#fff',
  },
  count: {
    color: Colors.muted,
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: Spacing.md,
  },
  sheet: {
    backgroundColor: Colors.panel,
    borderRadius: Radius.xl,
    borderWidth: 2,
    borderColor: Colors.borderOrange,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  sheetTitle: {
    color: Colors.foreground,
    fontSize: FontSize.md,
    fontWeight: '800',
  },
  sheetHint: {
    color: Colors.muted,
    fontSize: FontSize.xs,
  },
  monthHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthNav: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthNavText: {
    color: Colors.orange,
    fontSize: 24,
    fontWeight: '700',
  },
  monthLabel: {
    color: Colors.foreground,
    fontSize: FontSize.sm,
    fontWeight: '800',
  },
  weekRow: {
    flexDirection: 'row',
  },
  weekday: {
    flex: 1,
    textAlign: 'center',
    color: Colors.muted,
    fontSize: 11,
    fontWeight: '700',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.28%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.sm,
  },
  daySelected: {
    backgroundColor: Colors.glowBg,
  },
  dayEdge: {
    backgroundColor: Colors.accent,
  },
  dayText: {
    color: Colors.foreground,
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  dayTextSelected: {
    color: '#fff',
  },
  sheetActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  sheetBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sheetBtnText: {
    color: Colors.foreground,
    fontWeight: '700',
    fontSize: FontSize.sm,
  },
  sheetBtnPrimary: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  sheetBtnPrimaryText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: FontSize.sm,
  },
});
