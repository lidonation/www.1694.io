"""Tests for ballot_library.py on synthetic get-page objects: each hand-drawn control is found, and stray parts fail."""
import unittest

import ballot_library as g

R = g.ROOT


def rect(id_, name, x=0, y=0, w=40, h=40, **k):
    return dict(id=id_, name=name, type='rect', x=x, y=y, width=w, height=h, **k)


def text(id_, name, x=0, y=0):
    return dict(id=id_, name=name, type='text', x=x, y=y, width=30, height=12)


def page(*boards):
    objects = {R: dict(id=R, name='Root Frame', type='frame', shapes=[])}
    for name, layers in boards:
        bid = 'b-' + name
        objects[R]['shapes'].append(bid)
        objects[bid] = dict(id=bid, name=name, type='frame', shapes=[s['id'] for s in layers])
        objects.update({s['id']: s for s in layers})
    return {'objects': objects}


def choice(prefix, picked=None, locked=False, labels=True):
    layers = []
    for i, c in enumerate(g.CHOICES):
        name = f'queue choice / {c}' + (' / selected' if c == picked else '') + (' / locked' if locked else '')
        layers.append(rect(f'{prefix}{c}', name, x=i * 40))
        if c == picked:
            layers.append(dict(rect(f'{prefix}{c}-icon', 'icon / check', y=17), type='path'))
        if labels:
            layers.append(text(f'{prefix}{c}-label', f'queue choice / {c} label', x=i * 40))
    return layers


def button(prefix):
    return [rect(prefix, 'button / disabled', w=120, h=40), text(prefix + '-label', 'Sign and submit', x=10, y=14)]


def bar(prefix, votes=(), width=400):
    layers = [rect(prefix, 'transaction bar / track', w=width, h=8),
              rect(prefix + '-o', 'transaction bar / carried by every transaction', w=40, h=8),
              rect(prefix + '-h', 'hatch', w=40, h=8)]
    x = 40
    for i, (w, landed) in enumerate(votes):
        name = 'transaction bar / vote %d' % i + (' · landed, emptied' if landed else '')
        layers.append(rect(f'{prefix}-v{i}', name, x=x, w=w, h=8))
        x += w
    return layers


class Tests(unittest.TestCase):
    def rows(self, *boards):
        return [(b['name'], family, theme, state) for b, family, theme, state, _ in g.instances(page(*boards)['objects'])]

    def test_choice_states(self):
        rows = self.rows(('Ballot — 1280 — light', choice('a') + choice('b', 'Yes') + choice('c', 'No', True)),
                         ('Ballot — 1280 — dark', choice('d', locked=True)))
        self.assertEqual([r[1:] for r in rows], [(g.FAMILY_CHOICE, 'Light', 'None'), (g.FAMILY_CHOICE, 'Light', 'Yes'),
                                                 (g.FAMILY_CHOICE, 'Light', 'Disabled · No'),
                                                 (g.FAMILY_CHOICE, 'Dark', 'Disabled')])

    def test_narrow_boards_may_omit_choice_labels(self):
        self.assertEqual(len(self.rows(('Ballot — 375 — light', choice('a', labels=False)))), 1)
        with self.assertRaises(ValueError):
            self.rows(('Ballot — 1280 — light', choice('a', labels=False)))

    def test_button_and_bar_states(self):
        rows = self.rows(('Ballot — 768 — dark', button('btn') + bar('e') + bar('p', [(100, False)])
                          + bar('f', [(200, False), (140, False)]) + bar('l', [(100, True)])))
        self.assertEqual([r[3] for r in rows], ['Disabled', 'Empty', 'Part full', 'Full', 'Landed'])

    def test_linked_controls_are_not_counted(self):
        layers = choice('a')
        for s in layers:
            s['shapeRef'] = 'main'
        self.assertEqual(self.rows(('Ballot — 1280 — light', layers)), [])

    def test_out_of_order_choice_fails(self):
        layers = choice('a')
        layers[0], layers[2] = layers[2], layers[0]
        with self.assertRaises(ValueError):
            self.rows(('Ballot — 1280 — light', layers))

    def test_stray_part_outside_a_known_run_fails(self):
        stray = [rect('s', 'transaction bar / vote 3', h=8)]
        with self.assertRaises(ValueError):
            self.rows(('Ballot — 1280 — light', stray))

    def test_board_without_theme_fails(self):
        with self.assertRaises(ValueError):
            self.rows(('Ballot — 1280', button('btn')))

    def test_inventory_counts(self):
        data = page(('Ballot — 1280 — light', button('a') + bar('b')), ('Ballot — 1280 — dark', button('c')),
                    ('Sheet — 375 — light', []))
        self.assertEqual(g.inventory(data), {'boards': 3, 'candidate_boards': 2, 'board_families': 1,
                                             'controls': {g.FAMILY_BUTTON: 2, g.FAMILY_BAR: 1}})


if __name__ == '__main__':
    unittest.main()
