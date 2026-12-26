"""Mouvements ajoutés par No Excuses : ce que talktofit-3d-exercises n'a pas.

Même langage que ses propres mouvements (`motions/README.md` du dépôt d'origine). Ce fichier se copie dans
`motions/sets/z_noexcuses.py` avant la fabrication : voir `scripts/3d/README.md`.
"""
from lib import *
import numpy as np
from flow import skin_part
from gym import Piece
from gear import FRAME, STEEL, PAD, DARK, RUBBER, WOOD, BAND, STRAP, BLUE
from sets.a_squat import smith, FEET as SQF, UP_, SIDES_
from sets.b_lunge import split, M as LM, BACK, BB
from sets.c_legs import nordic
from sets.d_hinge import dumb, rdl, thrust, bridge, HM as HINGE, GM, HB, LAPD, ID, flat_db, on_hips
from sets.e_glutes import SIDELIE, SIDE, sidemat, STANDR, FK1, calf
from sets.f_bench import db_press, NEU
from sets.g_push import pushup, gripped, low_bar, plank, bars, DIP, DK, PU
from sets.h_press import SPLIT, REST
from sets.i_raise import SW, SB, SBK, PRONEI, PIK, S0, S1, RO, band_between, landmine
from sets.j_arms import curl, c, U, push, over
from sets.l_pulls import sweep, OV, H, rack
from sets.m_core import floor, LEGF, SIDEARM, hang, elbows_on, matf
from sets.n_power import (seq, jump, fly, thrown, onearm, OL, CB, FLOOR_, KNEE, POWER, EXT, TALL, RACK, DIPJ, DRIVE, OH, JM, SN, soh, DS, OA, BH, D1)
from sets.r_cardio import run, cycle, both, WALK, WALKM, WB, CR, sin, cos, FIGHT, jab, cross
from sets.s_machines import centred, pads


# Sangles accrochées au plafond : sur un téléphone, les poteaux du portique passaient devant le corps.
import sets.p_straps as straps_


def ceiling(g, z, y=straps_.AY, wide=.95):
    y = y * g.S
    g.box([0, y + .02, z], [.36, .04, .18])
    g.box([0, y - .02, z], [.06, .05, .06], DARK)
    return V(0, y - .04, z)


straps_.frame = ceiling


def like(set_):
    """Les exercices écrits depuis le dernier appel : mêmes erreurs fréquentes que cette famille."""
    for e in ALL[::-1]:
        if 'set' in e: break
        e['set'] = set_


V0 = V(0, 0, 0)
# --- pectoraux
db_press('Dumbbell Hex Press', 'ch tr.8 fd.5', th=NEU, low=(-.105, -.14, .19), top=(-.105, -.02, .62), el=(.7, -.9, -.4))
like('f_bench')


def band_behind(g):
    p = V(0, 1.30 * g.S, -1.15); g.beam([0, 0, p[2] - .05], [0, 1.7, p[2] - .05], .07); g.box([0, .02, p[2] - .05], [.5, .04, .5])
    for s, k in SIDES_: g.stretch(p + V(s * .03, 0, 0), lambda i, k=k: g.grip(k, i), .024); g.handle(k, .05, BAND)


ex('Band Chest Press', 'ch fd.7 tr.7', [dict(h=(.17, -.12, .10)), dict(h=(-.02, -.08, .62))], 3.0, REP, {**SPLIT, 'lean': 10, 'th': (-1, 0, 0), 'el': (.9, -.5, -.4)}, root='high', arm='ik', rig='grip', gear=band_behind, camera=(.9, .24, .9))
like('h_press')


def back_plate(g):
    """Un disque posé à plat sur le haut du dos."""
    q = skin_part(g.b, ('chest',), 2)

    def at(i):
        R = g.M[i][1][:, :3]; o = g.at('waist', i) + R @ V(0, .23, 0); v = (q.pose(g.M[i]) - o) @ R; near = np.hypot(v[:, 0], v[:, 1]) < .17
        return R, o + R @ V(0, 0, v[near, 2].min() - .022)
    g.carry('plate-front', at)


pushup('Weighted Push-Up', PU, gear=back_plate)
# --- dips et triceps au poids du corps
UPR = [dict(hip=(0, 1.295, -.005), lean=2), dict(hip=(0, 1.03, -.075), lean=9, hf=2)]


def dip_belt(g):
    b = lambda i: g.at('hips', i) + g.M[i][0][:, :3] @ V(0, .02, .13); r = lambda s: (lambda i: g.at('hips', i) + g.M[i][0][:, :3] @ V(s * .125, .03, .135)); d = lambda i: b(i) + V(0, -.34, .13)
    for s in (-1, 1): g.move(0, .014, .014, STEEL, r(s), d)
    g.move(0, .34, .34, RUBBER, lambda i: d(i) + V(0, -.12, -.02), lambda i: d(i) + V(0, -.12, .025)); bars(g)


def dip_help(g):
    bars(g); k = lambda i: (g.at('kneeL', i) + g.at('kneeR', i)) / 2 + V(0, -.075, -.10); g.move(1, .40, .30, PAD, lambda i: k(i) + V(0, -.07, 0), k); g.move(1, .06, .06, FRAME, lambda i: k(i) + V(0, -.10, 0), lambda i: V(0, k(i)[1] - .10, -.72)); g.beam([0, 0, -.74], [0, 1.9, -.74], .08); g.box([0, .03, -.5], [.50, .06, .8]); g.tower(-.84, .5, height=1.9)


ex('Triceps Dips', 'tr ch.6 fd.6', UPR, 3.2, LOWER, {**DIP, 'el': (.12, .1, -1)}, **DK)
ex('Weighted Dips', 'tr ch.8 fd.6', UPR, 3.4, LOWER, {**DIP, 'el': (.20, .1, -1)}, **{**DK, 'gear': dip_belt})
ex('Machine Assisted Dips', 'tr ch.8 fd.6', UPR, 3.2, LOWER, {**DIP, 'el': (.20, .1, -1), 'kb': 88, 'hf': 0, 'ap': 50}, **{**DK, 'gear': dip_help})
gripped('Bodyweight Tricep Extension', 'tr co.4 ch.3', .15, .80, (-1, 0, 0), (.15, -1, .35), prop=None, held=None, gear=low_bar(.80), low=.10, fz=.26)
# poirier contre un mur
def wall_heels(g): z = g.skin(('footL', 'footR', 'shinL', 'shinR'))[:, 2].max() + .004; g.box([0, 1.15, z + .03], [1.3, 2.3, .06], 0xDDE3E6, .01)


ex('Handstand Push-Up', 'fd sd.7 tr.8 tp.4 co.4', [dict(lean=178, hip=(0, 1.075, .0)), dict(lean=175, hip=(0, .872, -.02), nod=-26)], 3.4, (.05, .46, .52, .93), {'h': (.24, 0, .02), 'el': (.7, .3, -.8), 'hf': -2, 'kb': 3, 'ha': 1.5, 'ap': 34, 'nod': -12}, root='fix', leg='fk', arm='flat', gear=wall_heels, camera=(1, .20, -.75))
like('g_push')
# --- épaules et trapèzes
ex('Dumbbell Incline Shrug', 'tp ub.7 fa.3', [dict(sh=(0, -.012, .012)), dict(sh=(-.012, .045, -.045))], 2.6, (.05, .40, .52, .92), {**PRONEI, 'u': (.14, -1, .02), 'el': (.3, 0, -1), 'eb': 7, 'tw': 88}, prop='dumbbell', held='LR', **{**PIK, 'af': 'w'})
ex('Band Pull-Apart', 'rd ub.8 tp.4 sd.3', [dict(u=(.05, -.02, 1), el=(.9, -.4, 0)), dict(u=(1, -.03, .06), el=(0, -.3, -1))], 2.8, REP, {**SW, 'eb': 8, 'tw': 175}, rig='grip', gear=band_between)


def inside(g): p = g.side_tower(-1.15, 1.06, .22); g.cable(p, g.d_handle('L', p))


ex('Cable Internal Rotation', 'fd ch.5 la.4', [dict(elL=(-.8, 0, -.7)), dict(elL=(.92, 0, -.6))], 3.0, REP, {**SW, **REST, 'uL': RO['u'], 'ebL': 90, 'twL': 92}, rig='grip', gear=inside, camera=(.5, .26, 1))
ex('Side-Lying External Rotation', 'rd ub.5', [dict(elR=(.95, 0, -.45)), dict(elR=(-.55, 0, -.85))], 3.2, REP, {**SB, 'uR': (.10, -1, .02), 'ebR': 90, 'twR': 92}, **SBK)
like('i_raise')
seq('Barbell Push Press', JM, [(0, RACK), (.16, RACK), (.30, DIPJ), (.40, DRIVE), (.54, OH), (.70, OH), (.86, {**RACK, 'drop': .02})], 3.6, CB, **{**OL, 'shy': False}, quick=[(.30, .54)])
like('n_power')
# --- biceps et triceps
curl('EZ Bar Curl', keys=c(*U, (0, 0, -1), (0, 0, -1), tw=(14, 14)), prop='ez')


def high(g):
    for s, k in SIDES_: p = g.side_tower(s * 1.40, 1.80, .02); g.cable(p, g.d_handle(k, p))


ex('High Cable Curl', 'bi fa.4', [dict(eb=14), dict(eb=122)], 3.2, REP, {**SW, 'u': (1, .06, .06), 'el': (.05, -1, -.05), 'tw': 6}, rig='grip', gear=high, camera=(.25, .16, 1))


def band_top(g):
    p = V(0, 2.15, .50); g.beam([0, 0, .56], [0, 2.2, .56], .07); g.box([0, .02, .60], [.6, .04, .5]); g.beam([0, 2.17, .56], [0, 2.17, .46], .05)
    for s, k in SIDES_: g.stretch(p + V(s * .03, 0, 0), lambda i, k=k: g.grip(k, i), .024); g.handle(k, .05, BAND)


push('Band Tricep Pushdown', 92, band_top, base=dict(u=(.08, -1, .10)))
over('EZ Bar Overhead Tricep Extension', None, tw=160, base={**SW, 'lean': 0, 'u': (.0, 1, .05)}, keys=[dict(eb=120), dict(eb=10)], prop='ez', root='bal')
like('j_arms')
# --- jambes
split('Smith Machine Lunge', LM, {**BACK, 'pin': (0, 0, .02)}, zpin='hands', gear=smith, **BB)
like('b_lunge')
ex('Landmine Squat', 'q g.85 ad.5 co.4', [dict(drop=.004, lean=6), dict(drop=.235, lean=26)], 4.0, LOWER, {**SQF, 'h': (-.14, -.12, .24), 'th': (.2, 1, .3), 'el': (.6, -1, -.2)}, arm='ik', af='c', rig='grip', gear=landmine(z=1.25), camera=(1, .22, .8))


def behind_knees(g):
    p = V(0, .50 * g.S, 1.15); g.beam([0, 0, p[2] + .05], [0, 1.2, p[2] + .05], .08); g.box([0, .02, p[2] + .05], [.5, .04, .5])
    out = lambda k, s, i: g.at('knee' + k, i) + V(s * .072, -.03, -.01); far = lambda k, s, i: g.at('knee' + k, i) + V(s * .035, -.03, -.075)
    for s, k in SIDES_: g.stretch(p + V(s * .03, 0, 0), lambda i, k=k, s=s: out(k, s, i), .05); g.stretch(lambda i, k=k, s=s: out(k, s, i), lambda i, k=k, s=s: far(k, s, i), .05)
    g.stretch(lambda i: far('L', -1, i), lambda i: far('R', 1, i), .05)


ex('Spanish Squat', 'q g.5 ad.3', [dict(drop=.012, lean=3, hip=(0, 0, -.06)), dict(drop=.230, lean=8, hip=(0, 0, -.40))], 4.0, LOWER, {**SQF, 'fw': .085, 'kn': (.2, 0, 1), 'u': (.05, -.25, 1), 'el': (.9, -.5, 0), 'eb': 40, 'tw': 90}, root='high', gear=behind_knees, camera=(1, .22, .7))
like('a_squat')


def leg_ext_one():
    P = centred('leg-extension', .255); seat, back, hs = P.spot('^seat'), P.spot('^back'), P.spots('^frame', 'grips')

    def drive(g):
        s = P.spot('^shin roller'); T = np.linspace(0, 1, 49); R = np.array([P.point(s['mid'], s['group'], move=t) for t in T])

        def at(i):
            k = g.at('kneeR', i); d = unit((g.at('ankleR', i) - k) * V(0, 1, 1)); front = V(0, d[2], -d[1]); q = (R - k) @ front; o = np.argsort(q); return float(np.interp(.120, q[o], T[o]))
        return at
    ex('Single-Leg Extension', 'q', [dict(kbR=80, apR=-5), dict(kbR=12, apR=-12)], 3.4, None, dict(hip=(0, .72, -.05), lean=-34, bend=4, hf=99, ha=3, nod=14, el=(.6, -.3, -1), kbL=88, apL=4), rig='grip', root='sit', press=.022, own=lambda S: {'sh': (0, -.35 * (1 - S), 0), 'hf': 99 + 80 * (1 - S)},
       sit=pads(P, (('chest', 'pelvis'), back, (0, 0, 1), None), (('pelvis', 'thigh'), seat, UP_, None)), leg='fk', lf='w', arm='on', hold=lambda k, sw, p: P.grab(hs[0 if k == 'L' else 1], (0, 0, 1)), gear=lambda g: g.place(P, move=drive(g)), camera=(1, .22, .8))


leg_ext_one()


def ghd(g):
    """Banc à glute ham raise : coussin sous les genoux, chevilles bloquées."""
    k = (g.at('kneeL') + g.at('kneeR')) / 2; r = g.limb('R', .90, 0, 0); y = r[1]
    g.box([0, k[1] - .125, k[2] + .05], [.56, .14, .30], PAD, .06); g.beam([0, .03, k[2] + .05], [0, k[1] - .18, k[2] + .05], .08)
    for d in (.085, -.080): g.tube([-.26, y + d, r[2] + .01], [.26, y + d, r[2] + .01], .038, PAD)
    g.box([0, y + .0, r[2] - .24], [.50, .32, .03], FRAME, .008); g.beam([0, .03, r[2] - .26], [0, y, r[2] - .26], .07); g.beam([0, .03, r[2] - .26], [0, .03, k[2] + .30], .07)
    [g.beam([s * .28, y + .085, r[2] + .01], [s * .28, y - .08, r[2] - .24], .035) for s in (-1, 1)]; [g.box([0, .025, z], [.62, .05, .08]) for z in (r[2] - .26, k[2] + .30)]


ex('Glute Ham Raise', 'h g.8 ca.4 lb.4', [{**nordic(88), **CHEST}, {**nordic(6), **CHEST}], 4.4, (.05, .44, .52, .95), dict(pin=(0, .085, 0), hf=2, ha=3, ap=10, floor=.02), root='pin', at='knees', leg='fk', af='c', raised=lambda S: .82 * S, gear=ghd, camera=(1, .2, .55))
like('c_legs')
dumb('Dumbbell Romanian Deadlift', HINGE); rdl('Smith Machine Romanian Deadlift', HINGE, gear=smith)
thrust('Dumbbell Hip Thrust', GM, LAPD, gear=flat_db, **ID)
thrust('Smith Machine Hip Thrust', GM, HB, prop='bar-heavy', arm='bar', barf='hips', gear=lambda g: (on_hips(g), smith(g)))


def knee_ball(g):
    m = lambda i: (g.at('kneeL', i) + g.at('kneeR', i)) / 2 + V(0, -.02, .0); r = .105 * g.S; g.move(2, 2 * r, 2 * r, BLUE, lambda i: m(i) - V(0, r, 0), lambda i: m(i) + V(0, r, 0))


bridge('Adductor Ball Squeeze', 'ad g.3 co.2', dict(fw=.088, kn=(.10, 1, 0)), keys=[up_(0), up_(0, kn=(.02, 1, 0))], gear=knee_ball, sec=3.0)
like('d_hinge')
ex('Cable Hip Adduction', 'ad g.2', [dict(haL=30, side=-4, pside=-3), dict(haL=-12, side=0, hfL=16)], 3.0, None, {**STANDR, **HIPS, 'hfL': 10, 'apL': -6}, gear=lambda g: g.cable(g.side_tower(-1.20, .16), g.cuff('L')), camera=(.35, .2, 1), **FK1)
ex('Side-Lying Hip Adduction', 'ad g.2', [dict(haL=3), dict(haL=-22)], 2.8, None, {**SIDELIE, 'floor': .019, 'hfL': -2, 'kbL': 4, 'apL': -4, 'hfR': 74, 'kbR': 88, 'haR': -26, 'hrR': 0}, **{**SIDE, 'gear': sidemat}, leg='fk')
calf('Dumbbell Standing Calf Raise', base=HANG, prop='dumbbell', held='LR'); calf('Bodyweight Standing Calf Raise', h=.14)
calf('Barbell Standing Calf Raise', base=back_bar(), prop='bar', arm='bar', barf='back', root='high')
like('e_glutes')
# --- abdos
def wheel(g):
    m = lambda i: g.mid(i) * V(0, 1, 1); g.move(0, .19, .19, RUBBER, lambda i: m(i) - V(.022, 0, 0), lambda i: m(i) + V(.022, 0, 0)); g.move(0, .12, .12, FRAME, lambda i: m(i) - V(.026, 0, 0), lambda i: m(i) + V(.026, 0, 0)); g.bar(.05, .014, DARK); g.mat(-.55, 1.5)


ex('Ab Wheel Rollout', 'co la.6 tr.4 fd.4', [dict(lean=76, hf=74, kb=90, bend=12, hw=(.10, .095, .55)), dict(lean=74, hf=2, kb=18, bend=2, hw=(.10, .095, 1.40))], 4.2, (.05, .46, .54, .94), {'pin': (0, .056, 0), 'ha': 2, 'ap': 56, 'fl': 1, 'th': (-1, 0, 0), 'el': (.8, -.2, -.3), 'nod': -6}, root='pin', at='knees', leg='fk', arm='mix', rig='grip', gear=wheel, camera=(1, .22, .35))
WIPE = dict(hf=112, kb=6, bend=10, lean=-52, bar=(.55, .36), nod=8)
hang('Hanging Windshield Wipers', 'ob co.9 hf.6 la.5 fa.5', {}, base=dict(gw=.20)); ALL[-1]['spec'].update(keys=[{**WIPE, 'pturn': 0}, {**WIPE, 'pturn': 46, 'twist': -30}, {**WIPE, 'pturn': -46, 'twist': 30}], times=[(0, 0), (.02, 0), (.22, 1), (.28, 1), (.72, 2), (.78, 2), (.98, 0), (1, 0)]); ALL[-1]['seconds'] = 4.2
a_, back_, L_p = plank(0); HP = {'h': (.19, 0, 0), 'hw': (.19, 0, 0), 'fl': 1, 'el': (.6, .1, -.8), 'pin': (0, 0, -back_ - L_p), 'kb': 3, 'ha': 5, 'nod': -8, 'lean': 90 - a_, 'ap': a_ - 24}
TAP = dict(flL=0, hL=(-.36, -.02, .11), elL=(.8, -.8, .2), pside=3)
ex('Plank Shoulder Taps', 'co ob.6 fd.5 tr.3', [{}, TAP, mirror(TAP)], 3.0, [(0, 0), (.05, 0), (.19, 1), (.29, 1), (.44, 0), (.55, 0), (.69, 2), (.79, 2), (.94, 0), (1, 0)], HP, root='pin', at='tips', leg='fk', arm='mix', palm=True, gear=matf(-1.7, .35), camera=(1, .22, .5))
e_ = elbows_on(0); LOWP = dict(lean=90 - e_, ap=e_ - 24, hw=(.17, 0, .24), el=(.25, -.2, -1)); HALF = dict(lean=90 - (a_ + e_) / 2, ap=(a_ + e_) / 2 - 24)
UPL = {**HALF, 'hwL': (.19, 0, .02), 'hwR': (.17, 0, .24), 'elL': (.6, .1, -.8), 'elR': (.25, -.2, -1), 'pside': -4}
ex('Plank Up-Down', 'co tr.7 fd.6 ch.4 ob.4', [LOWP, UPL, {}, mirror(UPL)], 4.4, [(0, 0), (.08, 0), (.24, 1), (.30, 1), (.46, 2), (.56, 2), (.72, 3), (.78, 3), (.94, 0), (1, 0)], HP, root='pin', at='tips', leg='fk', arm='mix', palm=True, gear=matf(-1.7, .45), camera=(1, .22, .5))
floor('Flutter Kicks', 'co hf.8', [dict(hfL=100, hfR=117), dict(hfL=117, hfR=100)], 1.1, None, dict(kb=5, ha=1, ap=26, bend=8, nod=10, **SIDEARM), **{**LEGF, 'flow': True})
floor('Teaser', 'co hf.8 ob.4', [dict(hf=96, u=(.10, 1, .10), el=(1, 0, .2), eb=8, tw=90), dict(hf=132, lean=-50, bend=14, nod=4, u=(.04, .10, 1), el=(1, -.3, 0), eb=6, tw=90)], 4.6, (.05, .38, .60, .95), dict(kb=4, ha=1, ap=28), **LEGF)
ex('Stomach Vacuum', 'co ob.4', [dict(bend=2, lean=16), dict(bend=8, lean=18)], 6.0, HOLD, {**SW, 'fw': .10, 'drop': .03, 'kn': (.2, 0, 1), **HIPS}, camera=(.9, .20, 1))
like('m_core')
# --- haltérophilie, kettlebell, ballon
seq('Barbell Overhead Squat', 'q g.85 sd.6 co.6 ub.5 tp.4 ad.4', [(0, soh()), (.06, soh()), (.44, soh(.265, 20, -.12)), (.52, soh(.27, 20, -.12)), (.92, soh())], 4.4, SN, **OL)
seq('Clean Pull', 'g h.8 q.8 tp.9 lb.7 ub.6 ca.4', [(0, FLOOR_), (.20, KNEE), (.34, POWER), (.42, EXT), (.50, {**EXT, 'bar': (-.54, .12)}), (.62, TALL), (.80, KNEE)], 3.8, CB, **OL, quick=[(.34, .50)])
KBS = {**DS, 'th': (-.8, 0, .5), 'el': (.8, -.4, -.4)}; KBA = {**OA, 'prop': 'kettlebell-rack'}
KLOW = dict(drop=.055, lean=56, h=(-.17, -.52, -.24), nod=-14); KSW = dict(drop=.01, lean=8, h=(-.10, -.58, .22)); KPULL = dict(drop=.0, lean=-2, h=(-.02, -.28, .28), el=(.7, -.6, -.5)); KRK = dict(drop=.004, h=(.0, .03, .24), el=(.45, -1, .35), th=(-.7, .1, -.7)); KOH = dict(drop=.004, h=(.0, .63, .0), el=(1, -.4, .3), th=(-.9, 0, -.45), sh=(-.004, .03, 0))
seq('Kettlebell Clean', 'g h.8 q.6 tp.6 fd.5 bi.4 fa.5', onearm([(0, KLOW), (.17, KSW), (.27, KPULL), (.38, {**KRK, 'drop': .03}), (.50, KRK), (.68, KRK), (.84, {**KSW, 'lean': 16})]), 3.2, KBS, **KBA, quick=[(.17, .38)])
seq('Kettlebell Snatch', 'g h.8 sd.7 tp.7 fd.6 q.6 co.4', onearm([(0, KLOW), (.15, KSW), (.24, KPULL), (.34, dict(drop=.02, lean=0, h=(.03, .16, .28), el=(1, .1, .2), th=(-.9, 0, -.2))), (.44, KOH), (.64, KOH), (.76, dict(drop=.01, h=(.02, .10, .32), el=(.8, -.3, .1))), (.87, {**KSW, 'lean': 16})]), 3.8, KBS, **KBA, quick=[(.15, .44)])
B_ = lambda y, z, **k: dict(h=(-.055, y, z), **k)
seq('Medicine Ball Slam', 'la co.9 tr.6 g.6 q.5 fd.4', [(0, B_(.46, .14, drop=-.012, lean=-4, fp=14)), (.12, B_(.46, .10, drop=-.012, lean=-6, fp=14)), (.24, B_(-.10, .52, drop=.05, lean=26)), (.32, B_(-.40, .36, drop=.15, lean=48)), (.52, B_(-.48, .28, drop=.215, lean=46, nod=-10)), (.70, B_(-.16, .32, drop=.03, lean=8)), (.86, B_(.22, .34, drop=.004, lean=0))], 2.9, dict(fw=.115, fo=16, kn=(.35, 0, 1), **BH), arm='ik', far=.90, root='bal', fast=True, gear=thrown((.27, .50), lambda g: V(0, .16, .52), r=.15), camera=(1, .14, .75))
AIR = {**fly(.17), 'lean': 4, 'fp': 30}; JL = dict(drop=.19, lean=10, fzR=.34, fzL=-.36, fpL=50, knL=(.05, -.30, 1), u=(.22, -.7, .55), eb=50)
jump('Jumping Lunges', [(0, JL), (.15, {**JL, 'drop': .05, 'fpR': 18}), (.25, AIR), (.36, mirror({**JL, 'drop': .09})), (.50, mirror(JL)), (.65, mirror({**JL, 'drop': .05, 'fpR': 18})), (.75, AIR), (.86, {**JL, 'drop': .09})], 2.4, 'q g.9 ca.6 h.5 ad.3')
like('n_power')
# --- tirage à l'élastique
def band_lat(g):
    p = V(0, 2.05, 1.15); g.beam([0, 0, 1.21], [0, 2.1, 1.21], .07); g.box([0, .02, 1.21], [.6, .04, .5])
    for s, k in SIDES_: g.stretch(p + V(s * .03, 0, 0), lambda i, k=k: g.grip(k, i), .024); g.handle(k, .05, BAND)


sweep('Band Straight-Arm Pulldown', lambda g, p: None); ALL[-1]['gear'] = band_lat
like('l_pulls')
# --- cardio
run('Outdoor Walk', 1.08, WALKM, base=WB, **WALK)


def recumbent():
    BB_ = V(0, .50, .36); hips = (0, .60, -.52); bars_ = (.20, .60, -.36)

    def f(p):
        def ft(q): return dict(fz=float(BB_[2] - .03 + CR * sin(q)), fy=float(BB_[1] - .06 + CR * cos(q)), fp=-52 + 10 * sin(q))
        return both(ft(p), ft(p + .5))

    def g_(g):
        S = g.S; bb = BB_ * S; seat = g.pad(('pelvis', 'thigh'), UP_, (.40, .36, .07), centre=g.at('hips') * V(0, 1, 1) + V(0, 0, .02)); b = g.pad(('chest',), g.M[0][1][:, :3] @ Z, (.38, .56, .07))
        g.beam([0, .08, -.80 * S], [0, .08, .78 * S], .09); [g.box([0, .03, z * S], [.56, .06, .09]) for z in (-.80, .78)]; g.beam([0, .08, seat[2]], [0, seat[1] - .07, seat[2]], .08); g.beam([0, seat[1] - .09, seat[2]], [0, b[1] - .05, b[2] - .11], .05)
        g.fix(0, .50, .50, DARK, [-.055, bb[1] - .02, bb[2] + .10], [.055, bb[1] - .02, bb[2] + .10]); g.beam([0, .08, bb[2] + .10], [0, bb[1] - .2, bb[2] + .10], .10); g.beam([0, bb[1], bb[2] + .16], [0, 1.12, bb[2] + .20], .05); g.box([0, 1.16, bb[2] + .19], [.30, .20, .05], DARK, .02)
        for s, k, q in ((-1, 'L', 0.), (1, 'R', .5)):
            g.tube(g.grip(k, 0) - V(0, 0, .09), g.grip(k, 0) + V(0, 0, .09), .016, RUBBER); g.beam(g.grip(k, 0) - V(0, .02, 0), [g.grip(k, 0)[0], seat[1] - .09, seat[2]], .03); g.beam([0, seat[1] - .09, seat[2]], [g.grip(k, 0)[0], seat[1] - .09, seat[2]], .03)
            pd = lambda i, q=q, s=s: bb + V(s * .075, CR * S * cos(i / g.n + q), CR * S * sin(i / g.n + q)); g.move(1, .030, .018, STEEL, lambda i, s=s: bb + V(s * .075, 0, 0), pd); a, z = (lambda i, k=k: g.sole(k, i, .014, -.02)), (lambda i, k=k: g.sole(k, i, .014, .10)); g.move(1, .10, .022, DARK, a, z)
    cycle('Recumbent Bike', 'q g.7 h.7 ca.5', f, .95, base=dict(fw=.062, fo=3, kn=(.08, 1, .2), hip=hips, lean=-22, nod=10, h=bars_, th=(0, .1, 1), el=(.5, -.4, -1)), root='fix', arm='ik', hand='w', soft=True, rig='grip', gear=g_, camera=(1, .16, .45))


recumbent()


def bag(g):
    z = max(g.grip(k, i)[2] for k in 'LR' for i in range(g.n)) + .19; g.fix(0, .36, .36, 0x5A2A2A, [0, .62, z], [0, 1.72, z]); g.fix(0, .365, .365, DARK, [0, 1.58, z], [0, 1.64, z]); [g.fix(0, .012, .012, STEEL, [x, 1.72, z + d], [0, 2.12, z]) for x, d in ((-.14, 0), (.14, 0), (0, .14), (0, -.14))]; g.beam([0, 2.14, z], [0, 2.14, z + .62], .07); g.beam([0, 0, z + .60], [0, 2.17, z + .60], .08); g.box([0, .03, z + .50], [.8, .06, .7], DARK)


ex('Heavy Bag', 'fd sd.7 tr.7 co.8 ca.4 ob.7', [{}, jab, {}, cross, {'drop': .04}, jab, {}], 3.4, [0, .11, .23, .36, .52, .70, .82], {**FIGHT, 'twist': -8, 'lean': 5}, flow=True, root='high', arm='ik', af='c', rig='grip', fast=True, gear=bag, camera=(1, .14, .45))
like('r_cardio')


# --- écarts restants avec MoveKit
from sets.f_bench import bar_press, CH as PEC
from sets.e_glutes import backext, roman_one
from sets.h_press import bar_ohp, reverse_pec, SIT
from sets.q_mobility import QW, QB, SLOW

bar_press('Larsen Press', PEC + ' co.4', leg='fk', lf='w', floor=dict(hf=93, kb=5, ha=9, ap=-14))
like('f_bench')
bar_ohp('Smith Machine Standing Overhead Press', gear=smith, prop='bar-heavy', keys=[dict(bar=(.03, .055), el=(.35, -1, .45)), dict(bar=(.60, .055), el=(1, -.4, .3), sh=(-.004, .03, 0))])


def one_pec(g):
    hand = g.handle; g.handle = lambda k, *a, **q: hand(k, *a, **q) if k == 'L' else None; reverse_pec(g); g.handle = hand


ex('Single Arm Reverse Pec Deck', 'rd ub.7 tp.4 co.3', [dict(uL=(.06, -.06, 1)), dict(uL=(1, -.04, -.18))], 3.4, REP, {**SIT, 'hip': (0, .55, -.30), 'lean': 4, 'elL': (.8, -.6, -.2), 'ebL': 16, 'twL': 95, 'uR': (.30, -1, .24), 'elR': (.4, 0, -1), 'ebR': 34, 'twR': 90}, root='fix', rig='grip', gear=one_pec, camera=(-.85, .28, -.75))
like('h_press')
backext('Single Leg Back Extension', 'g h.9 lb.7', 45, 46, 104, dict(hfR=8, kbR=74, apR=20), gear=lambda g: roman_one(g))
like('e_glutes')


def low_band(g): x, z = .62, .10; g.fix(0, .05, .05, DARK, [x, .02, z - .12], [x, .02, z + .12]); g.stretch(V(x, .05, z), lambda i: g.grip('L', i), .024); g.handle('L', .05, BAND)


# Diagonale : de la hanche opposée jusqu'au-dessus de l'épaule, pouce vers l'arrière en haut.
ex('Band D2 Flexion', 'sd fd.8 rd.7 ub.5', [dict(uL=(-.62, -.80, .46), elL=(1, 0, -.4), twL=60), dict(uL=(.10, .10, 1), elL=(1, -.3, 0), twL=80), dict(uL=(.66, .90, .16), elL=(1, -.4, -.2), twL=110, shL=(-.004, .026, 0))], 3.4, [(0, 0), (.06, 0), (.25, 1), (.44, 2), (.54, 2), (.75, 1), (.96, 0), (1, 0)], {**SW, **REST, 'ebL': 9}, rig='grip', gear=low_band, camera=(.4, .20, 1))
like('i_raise')
ex('Thread the Needle', 'ob ub.8 rd.5', [dict(twist=30, look=16, uR=(1, .05, .05), elR=(0, -.4, -1), lean=92, ebR=12), dict(twist=-6, look=0, uR=(.75, -.45, .45), elR=(1, -.2, -.6), lean=96, ebR=118), dict(twist=-42, look=-12, uR=(-.64, .02, .80), elR=(0, .4, 1), lean=103, ebR=14)], 5.4, [(0, 0), (.08, 0), (.24, 1), (.42, 2), (.62, 2), (.80, 1), (.96, 0), (1, 0)], {**QB, 'twR': 90, 'hL': (.17, 0, .50), 'hyL': 20}, **{**QW, 'arm': 'fk', 'armL': 'flat', 'camera': (.7, .3, 1)}); ALL[-1]['spec']['modes']['af'] = 'c'
like('q_mobility')

# --- carte du corps : debout, tous les muscles nommés (`node scripts/3d/render.mjs body`). Pas un exercice : `pack.mjs` ne le liste pas.
ex('Anatomy', 'q g h ad ab ca ti hf ch fd sd rd tr bi fa la ub tp lb co ob ne', [dict(nod=0), dict(nod=.4)], 4.0, HOLD, {**SW, 'fw': .115, 'fo': 14, 'u': (.34, -1, .02), 'el': (.2, 0, -1), 'eb': 10, 'tw': 150}, camera=(0, .06, 1))
