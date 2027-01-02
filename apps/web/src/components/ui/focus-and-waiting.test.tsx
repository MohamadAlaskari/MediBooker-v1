import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Clock } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { BarList } from './bar-list';
import { Button, LinkButton } from './button';
import { ColumnChart } from './column-chart';
import { SegmentedControl } from './segmented-control';
import { Select, SelectContent, SelectItem, SelectTrigger } from './select';
import { StatToggle } from './stat-card';
import { Tab, TabList, TabPanel, Tabs } from './tabs';
import { PasswordField, TextAreaField, TextField } from './text-field';

function classListsOf(html: string): readonly string[] {
  return [...html.matchAll(/class="([^"]*)"/g)].map(([, classes]) => classes ?? '');
}

const SOURCE = fileURLToPath(new URL('../..', import.meta.url));
const COMPONENTS = readdirSync(SOURCE, { recursive: true, encoding: 'utf8' }).filter(
  (file) => file.endsWith('.tsx') && !file.endsWith('.test.tsx'),
);

/** The class lists as a component writes them, a string or a template on one line. */
function writtenClassListsOf(file: string): readonly string[] {
  const source = readFileSync(join(SOURCE, file), 'utf8');
  return [...source.matchAll(/'[^'\n]*'|"[^"\n]*"|`[^`\n]*`/g)].map(([text]) => text);
}

function hidesItsRing(classes: string): boolean {
  return classes.includes(':outline-2') && /(?:^|[\s'"`])outline-none(?:$|[\s'"`])/.test(classes);
}

const press = vi.fn();

const WITH_A_RING: readonly (readonly [string, ReactNode])[] = [
  ['a button', <Button key="button">Send</Button>],
  [
    'a link button',
    <LinkButton key="link" href="/en">
      Go
    </LinkButton>,
  ],
  [
    'a tab and its panel',
    <Tabs key="tabs">
      <TabList aria-label="Tabs">
        <Tab id="one">One</Tab>
      </TabList>
      <TabPanel id="one">Panel</TabPanel>
    </Tabs>,
  ],
  ['a text field', <TextField key="text" label="Name" />],
  ['a text area', <TextAreaField key="area" label="Note" />],
  ['a password field', <PasswordField key="secret" label="Key" showLabel="S" hideLabel="H" />],
  [
    'a select',
    <Select key="select" aria-label="Service">
      <SelectTrigger />
      <SelectContent>
        <SelectItem id="one">One</SelectItem>
      </SelectContent>
    </Select>,
  ],
  [
    'a segmented control',
    <SegmentedControl
      key="segments"
      label="View"
      segments={[{ id: 'one', text: 'One' }]}
      value="one"
      onChange={press}
    />,
  ],
  [
    'a figure',
    <StatToggle
      key="figure"
      label="Exports"
      value="2"
      hint="Copies"
      Icon={Clock}
      onChange={press}
    />,
  ],
  [
    'a bar',
    <BarList
      key="bars"
      title="Groups"
      bars={[{ id: 'one', name: 'One', count: 1 }]}
      format={String}
      chosen={undefined}
      onChange={press}
    />,
  ],
  [
    'a column',
    <ColumnChart
      key="columns"
      labelledBy="title"
      columns={[{ count: 1, label: ['One'], name: 'One: 1', tip: { count: '1', of: 'One' } }]}
      density={{ wide: 1, phone: 1 }}
      countFrom="LAST"
      format={String}
      onPress={press}
    />,
  ],
];

describe('the focus ring', () => {
  // Axe cannot see this: `outline-none` sets --tw-outline-style, which `outline-2` then reads.
  it.each(WITH_A_RING)('of %s is not hidden by its own classes', (_name, element) => {
    const lists = classListsOf(renderToStaticMarkup(element));
    expect(lists.filter((classes) => classes.includes(':outline-2')).length).toBeGreaterThan(0);
    expect(lists.filter(hidesItsRing)).toEqual([]);
  });

  // The menu of the languages lost its ring this way: a part that no test above draws.
  it('is hidden by no component of the site', () => {
    const lists = COMPONENTS.flatMap((file) =>
      writtenClassListsOf(file).map((classes) => ({ file, classes })),
    );
    expect(lists.filter(({ classes }) => classes.includes(':outline-2')).length).toBeGreaterThan(5);
    expect(lists.filter(({ classes }) => hidesItsRing(classes))).toEqual([]);
  });
});

describe('a button with a running request', () => {
  const html = renderToStaticMarkup(<Button isPending>Send</Button>);

  it('stays focusable, because a disabled one drops the focus to the page', () => {
    expect(html).not.toMatch(/\sdisabled(=|\s|>)/);
    expect(html).toContain('aria-disabled="true"');
  });

  it('looks as if it waits', () => {
    expect(html).toContain('data-pending="true"');
    expect(html).toContain('data-[pending]:bg-bg-disabled');
  });

  it('is disabled only when asked for that', () => {
    expect(renderToStaticMarkup(<Button isDisabled>Send</Button>)).toMatch(/\sdisabled(=|\s|>)/);
  });

  it('does not send a form again', () => {
    const waiting = renderToStaticMarkup(
      <Button type="submit" isPending>
        Send
      </Button>,
    );
    expect(waiting).toContain('type="button"');
  });
});
