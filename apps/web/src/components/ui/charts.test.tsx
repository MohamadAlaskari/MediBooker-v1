import { Clock } from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { BarList } from './bar-list';
import { ColumnChart, type Column } from './column-chart';
import { SegmentedControl } from './segmented-control';
import { StatToggle } from './stat-card';

const press = vi.fn();

function columnsOf(counts: readonly number[]): readonly Column[] {
  return counts.map((count, index) => ({
    count,
    label: [`L${String(index)}`],
    name: `Column ${String(index)}: ${String(count)}`,
    tip: { count: String(count), of: `Column ${String(index)}` },
  }));
}

function chartOf(
  counts: readonly number[],
  chosen?: number | null,
  bands: readonly { readonly from: number; readonly to: number }[] = [],
): string {
  return renderToStaticMarkup(
    <ColumnChart
      labelledBy="title"
      columns={columnsOf(counts)}
      density={{ wide: 1, phone: 2 }}
      countFrom="LAST"
      format={(count) => `n${String(count)}`}
      bands={bands}
      onPress={press}
      {...(chosen === undefined ? {} : { chosen })}
    />,
  );
}

function buttonsOf(html: string): readonly string[] {
  return html.match(/<button[^>]*>/g) ?? [];
}

describe('a column chart', () => {
  it('is one group of buttons, each of which says its number', () => {
    const html = chartOf([3, 0, 6]);
    expect(html).toContain('role="toolbar"');
    const buttons = buttonsOf(html);
    expect(buttons).toHaveLength(3);
    expect(buttons[0]).toContain('aria-label="Column 0: 3"');
    expect(buttons[0]).not.toContain('disabled=""');
    // Of nothing there is nothing to show.
    expect(buttons[1]).toContain('disabled=""');
    expect(buttons[0]).not.toContain('aria-pressed');
  });

  it('draws the highest one the highest, and the others to its measure', () => {
    const html = chartOf([3, 0, 6]);
    expect([...html.matchAll(/height:([\d.]+)%/g)].map(([, height]) => height)).toEqual([
      '44',
      '88',
    ]);
  });

  it('writes the numbers on few columns, and a scale beside many', () => {
    const few = chartOf([1, 2, 3]);
    expect(few.match(/>n\d+</g)).toEqual(['>n1<', '>n2<', '>n3<']);
    const many = chartOf(Array.from({ length: 20 }, (_, index) => index));
    // The longest number of the scale for its width, its lines, and the number of the highest.
    expect(many.match(/>n\d+</g)).toEqual(['>n15<', '>n0<', '>n5<', '>n10<', '>n15<', '>n19<']);
  });

  it('marks times behind the columns, each where it is in the reading direction', () => {
    expect(chartOf([1, 2])).not.toContain('inset-inline-start');
    const html = chartOf([1, 2], undefined, [
      { from: 0, to: 0.25 },
      { from: 0.5, to: 1 },
    ]);
    expect(
      [...html.matchAll(/inset-inline-start:([\d.]+)%;width:([\d.]+)%/g)].map(
        ([, start, width]) => [start, width],
      ),
    ).toEqual([
      ['0', '25'],
      ['50', '50'],
    ]);
  });

  it('says which column is chosen, and lets it be taken back also when it is empty by now', () => {
    const buttons = buttonsOf(chartOf([3, 0, 6], 1));
    expect(buttons[0]).toContain('aria-pressed="false"');
    expect(buttons[1]).toContain('aria-pressed="true"');
    expect(buttons[1]).not.toContain('disabled=""');
    expect(buttonsOf(chartOf([3, 0, 6], null))[0]).toContain('aria-pressed="false"');
  });
});

describe('a bar list', () => {
  const html = renderToStaticMarkup(
    <BarList
      title={<h3>Groups</h3>}
      bars={[
        { id: 'NONE', name: 'None', count: 0 },
        { id: 'FEW', name: 'Few', count: 2 },
        { id: 'MANY', name: 'Many', count: 8 },
        { id: 'OTHER', name: 'Other', count: 4, isFixed: true },
      ]}
      format={String}
      chosen="FEW"
      onChange={press}
    />,
  );

  it('begins with the most, and ends with what there is none of', () => {
    const order = ['Many', 'Other', 'Few', 'None'].map((name) => html.indexOf(`>${name}<`));
    expect(order).toEqual(order.toSorted((one, other) => one - other));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...html.matchAll(/width:([\d.]+)%/g)].map(([, width]) => width)).toEqual([
      '100',
      '50',
      '25',
    ]);
  });

  it('has a button for each that can be chosen, and no other', () => {
    const buttons = buttonsOf(html);
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toContain('aria-pressed="false"');
    expect(buttons[1]).toContain('aria-pressed="true"');
  });
});

describe('a figure that leads to its entries', () => {
  const figure = { label: 'Exports', value: '2', hint: 'copies', Icon: Clock };

  it('is a button that says whether it is pressed', () => {
    const html = renderToStaticMarkup(<StatToggle {...figure} isSelected onChange={press} />);
    expect(buttonsOf(html)[0]).toContain('aria-pressed="true"');
    expect(html).toContain('lucide-check');
  });

  it('is no button where there is nothing to show', () => {
    const html = renderToStaticMarkup(<StatToggle {...figure} value="0" />);
    expect(buttonsOf(html)).toHaveLength(0);
    expect(html).toContain('lucide-clock');
  });
});

describe('a segmented control', () => {
  it('is a choice of one, with a name', () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="Diagram"
        segments={[
          { id: 'DAYS', text: 'Over time' },
          { id: 'HOURS', text: 'By time of day' },
        ]}
        value="HOURS"
        onChange={press}
      />,
    );
    expect(html).toMatch(
      /role="radiogroup"[^>]*aria-label="Diagram"|aria-label="Diagram"[^>]*role="radiogroup"/,
    );
    const [first, second] = buttonsOf(html);
    expect(first).toContain('aria-checked="false"');
    expect(second).toContain('aria-checked="true"');
  });
});
