/* 오브 크래프터 — 게임 데이터 v6.0
 * 8구역(테마 셔플) · 89장 카드 · 전술 기믹 · 오브 각성 · 대장간
 * 순수 데이터 + 텍스트 생성기. DOM 의존 없음. */
(function (root) {
  'use strict';

  /* ───────────────────────── 태세 ───────────────────────── */
  const stances = {
    blood: {
      id: 'blood', name: '혈검 태세', job: '마검사', sig: 'sword',
      color: '#ff3b5c', glow: '#ff6b81',
      hp: 92, energy: 3,
      tagline: '피를 대가로 검을 벼린다',
      desc: '출혈은 방어를 무시하고, 출혈 피해의 60%를 체력으로 되돌려받는다. 출혈 중첩 1당 공격 피해 +1. 체력 50% 이하일 때 피해 +35%. 맞거나 자해하면 혈기가 쌓인다.',
      passive: '혈계약 · 갈증',
      passiveText: '출혈 흡혈 60% · 출혈 중첩당 피해 +1 · 50% 이하 +35% · 피격/자해로 혈기 축적(최대 10)',
      deck: ['strike', 'strike', 'strike', 'strike', 'defend', 'defend', 'defend', 'bloodStrike', 'selfCut', 'bleedSlash']
    },
    star: {
      id: 'star', name: '성좌 태세', job: '술사', sig: 'star',
      color: '#8b7bff', glow: '#b3a8ff',
      hp: 78, energy: 3,
      tagline: '별의 공명으로 주문을 두 번 발동한다',
      desc: '매 턴 시작 시 공명 +1 (최대 3). 공명 1을 소모해 낸 카드는 효과가 1회 더 발동된다. 공격/기술을 번갈아 내면 공명 체인이 쌓여 마나와 드로우를 환급한다.',
      passive: '성운 · 공명 체인',
      passiveText: '턴 시작 공명 +1 (최대 3) · 공명 1 소모 → 효과 1회 추가 · 타입 교차 3회 → 에너지 +1 · 드로우 1',
      deck: ['strike', 'strike', 'strike', 'strike', 'defend', 'defend', 'defend', 'starStrike', 'starlight', 'galaxy']
    },
    iron: {
      id: 'iron', name: '기갑 태세', job: '저격수', sig: 'crosshair',
      color: '#ffb638', glow: '#ffd479',
      hp: 82, energy: 3,
      tagline: '탄환을 장전하고 과열을 넘겨 쏜다',
      desc: '표식 부여 시 +1. 표식 1당 받는 공격 피해 +20%, 치명타 확률 +28%. 공격마다 탄환을 소모해 피해 +7, 과열이 80 이상이면 피해 +30%. 100을 넘기면 다음 턴 과부하.',
      passive: '조준 · 탄환/과열',
      passiveText: '표식 부여 +1 · 표식당 피해 +20% · 치명타 +28% · 탄환 소모 +7피해 · 과열 80+ 피해 +30% / 100+ 과부하',
      deck: ['strike', 'strike', 'strike', 'strike', 'defend', 'defend', 'defend', 'markShot', 'cover', 'snipe']
    }
  };

  /* ───────────────────────── 카드 ─────────────────────────
   * ops:
   *  dmg   {v, hits, all, pierce, resScale, markedBonus, bloodScale, chainScale, ammo, modScale, perExhaust, heatBonus}
   *  blk   {v, modScale}
   *  draw {v} · eng {v} · nextEng {v} · hpx {v} · heal {v}
   *  st {who:'foe'|'me', key, v, all} · charge {v}
   *  heat {v} · ammo {v} · blood {v} · spendBlood {v} · shellBreak {v} · discardDraw {v}
   * card def: retain(보류) · innate(선천) · exhaust(소멸) · curse(방해) · modScaleOps
   */
  const cards = {
    /* ── 기본 ── */
    strike: { name: '일격', cost: 1, type: 'attack', rarity: 'basic', stance: 'any', sig: 'sword', ops: [{ op: 'dmg', v: 7 }] },
    defend: { name: '방어', cost: 1, type: 'skill', rarity: 'basic', stance: 'any', sig: 'shield', ops: [{ op: 'blk', v: 6 }] },

    /* ── 중립 (18) ── */
    heavy: { name: '강타', cost: 2, type: 'attack', rarity: 'common', stance: 'any', sig: 'sword', ops: [{ op: 'dmg', v: 16 }] },
    flurry: { name: '연격', cost: 1, type: 'attack', rarity: 'common', stance: 'any', sig: 'sword', ops: [{ op: 'dmg', v: 5, hits: 2 }] },
    bulwark: { name: '철벽', cost: 2, type: 'skill', rarity: 'common', stance: 'any', sig: 'shield', ops: [{ op: 'blk', v: 15 }] },
    focus: { name: '집중', cost: 1, type: 'skill', rarity: 'common', stance: 'any', sig: 'star', ops: [{ op: 'draw', v: 3 }] },
    drain: { name: '흡혈', cost: 2, type: 'attack', rarity: 'uncommon', stance: 'any', sig: 'sword', ops: [{ op: 'dmg', v: 8 }, { op: 'heal', v: 4 }] },
    fracture: { name: '균열', cost: 1, type: 'attack', rarity: 'common', stance: 'any', sig: 'crosshair', ops: [{ op: 'dmg', v: 6 }, { op: 'st', who: 'foe', key: 'mark', v: 2 }] },
    mend: { name: '재생', cost: 1, type: 'skill', rarity: 'uncommon', stance: 'any', sig: 'plus', exhaust: true, ops: [{ op: 'heal', v: 8 }] },
    fortify: { name: '요새화', cost: 1, type: 'skill', rarity: 'uncommon', stance: 'any', sig: 'shield', ops: [{ op: 'blk', v: 8 }, { op: 'nextEng', v: 1 }] },
    twinFang: { name: '쌍아', cost: 2, type: 'attack', rarity: 'uncommon', stance: 'any', sig: 'sword', ops: [{ op: 'dmg', v: 7, hits: 2 }, { op: 'st', who: 'foe', key: 'bleed', v: 2 }] },
    /* v6 신규 중립 */
    brace: { name: '버티기', cost: 1, type: 'skill', rarity: 'common', stance: 'any', sig: 'shield', retain: true, ops: [{ op: 'blk', v: 7 }] },
    aimedStrike: { name: '겨눈 일격', cost: 1, type: 'attack', rarity: 'common', stance: 'any', sig: 'sword', innate: true, ops: [{ op: 'dmg', v: 9 }] },
    emberToss: { name: '잿불 투척', cost: 1, type: 'attack', rarity: 'common', stance: 'any', sig: 'flame', ops: [{ op: 'dmg', v: 4 }, { op: 'st', who: 'foe', key: 'burn', v: 3 }] },
    purge: { name: '정화', cost: 1, type: 'skill', rarity: 'uncommon', stance: 'any', sig: 'shield', ops: [{ op: 'blk', v: 5, perExhaust: 2 }, { op: 'draw', v: 1 }] },
    recycle: { name: '재활용', cost: 0, type: 'skill', rarity: 'common', stance: 'any', sig: 'draw', exhaust: true, ops: [{ op: 'draw', v: 2 }] },
    sharpen: { name: '연마', cost: 1, type: 'skill', rarity: 'uncommon', stance: 'any', sig: 'plus', retain: true, ops: [{ op: 'st', who: 'me', key: 'str', v: 2 }, { op: 'blk', v: 4 }] },
    bloodOffering: { name: '피의 공물', cost: 0, type: 'skill', rarity: 'uncommon', stance: 'any', sig: 'plus', exhaust: true, ops: [{ op: 'hpx', v: 4 }, { op: 'eng', v: 2 }] },
    quickJab: { name: '잽', cost: 0, type: 'attack', rarity: 'common', stance: 'any', sig: 'sword', ops: [{ op: 'dmg', v: 4 }, { op: 'draw', v: 1 }] },
    modStrike: { name: '벼려낸 일격', cost: 1, type: 'attack', rarity: 'uncommon', stance: 'any', sig: 'sword', ops: [{ op: 'dmg', v: 6, modScale: 2 }] },
    lastStand: { name: '최후의 버팀', cost: 2, type: 'skill', rarity: 'rare', stance: 'any', sig: 'shield', exhaust: true, ops: [{ op: 'blk', v: 20, perExhaust: 3 }, { op: 'heal', v: 4 }] },

    /* ── 혈검 (22) ── */
    bloodStrike: { name: '혈격', cost: 1, type: 'attack', rarity: 'basic', stance: 'blood', sig: 'sword', ops: [{ op: 'dmg', v: 11 }, { op: 'hpx', v: 2 }] },
    selfCut: { name: '자상', cost: 0, type: 'skill', rarity: 'basic', stance: 'blood', sig: 'plus', ops: [{ op: 'hpx', v: 3 }, { op: 'eng', v: 1 }, { op: 'draw', v: 1 }] },
    bleedSlash: { name: '출혈 참격', cost: 2, type: 'attack', rarity: 'basic', stance: 'blood', sig: 'sword', ops: [{ op: 'dmg', v: 12 }, { op: 'st', who: 'foe', key: 'bleed', v: 3 }] },
    bloodThirst: { name: '피의 갈증', cost: 1, type: 'attack', rarity: 'common', stance: 'blood', sig: 'sword', ops: [{ op: 'dmg', v: 5 }, { op: 'st', who: 'foe', key: 'bleed', v: 2 }, { op: 'heal', v: 3 }] },
    bloodBurst: { name: '혈폭발', cost: 3, type: 'attack', rarity: 'rare', stance: 'blood', sig: 'sword', ops: [{ op: 'dmg', v: 30 }, { op: 'hpx', v: 4 }] },
    bloodGuard: { name: '혈계', cost: 1, type: 'skill', rarity: 'common', stance: 'blood', sig: 'shield', ops: [{ op: 'blk', v: 14 }, { op: 'hpx', v: 1 }] },
    massacre: { name: '학살', cost: 2, type: 'attack', rarity: 'uncommon', stance: 'blood', sig: 'sword', ops: [{ op: 'dmg', v: 9, all: true }] },
    chainSlash: { name: '사슬 베기', cost: 1, type: 'attack', rarity: 'common', stance: 'blood', sig: 'sword', ops: [{ op: 'dmg', v: 5, hits: 2 }] },
    heartPierce: { name: '심장 찌르기', cost: 2, type: 'attack', rarity: 'uncommon', stance: 'blood', sig: 'sword', ops: [{ op: 'dmg', v: 12 }, { op: 'st', who: 'foe', key: 'bleed', v: 4 }] },
    bloodScript: { name: '혈서', cost: 1, type: 'skill', rarity: 'common', stance: 'blood', sig: 'plus', ops: [{ op: 'blk', v: 4 }, { op: 'draw', v: 1 }] },
    berserk: { name: '광혈', cost: 1, type: 'skill', rarity: 'uncommon', stance: 'blood', sig: 'sword', ops: [{ op: 'hpx', v: 4 }, { op: 'st', who: 'me', key: 'str', v: 3 }] },
    bloodMoon: { name: '혈월', cost: 2, type: 'attack', rarity: 'rare', stance: 'blood', sig: 'sword', ops: [{ op: 'dmg', v: 9, all: true }, { op: 'st', who: 'foe', key: 'bleed', v: 2, all: true }] },
    /* v6 신규 혈검 */
    crimsonEdge: { name: '진홍 칼날', cost: 1, type: 'attack', rarity: 'common', stance: 'blood', sig: 'sword', ops: [{ op: 'dmg', v: 8, bloodScale: 2 }, { op: 'blood', v: 1 }] },
    bloodRite: { name: '혈의 의식', cost: 1, type: 'skill', rarity: 'common', stance: 'blood', sig: 'plus', ops: [{ op: 'blood', v: 3 }, { op: 'draw', v: 1 }] },
    sacrifice: { name: '희생', cost: 0, type: 'skill', rarity: 'uncommon', stance: 'blood', sig: 'plus', ops: [{ op: 'hpx', v: 5 }, { op: 'blood', v: 4 }, { op: 'eng', v: 1 }] },
    thirstFang: { name: '갈증의 송곳니', cost: 1, type: 'attack', rarity: 'uncommon', stance: 'blood', sig: 'sword', ops: [{ op: 'dmg', v: 5, hits: 2, bloodScale: 1 }] },
    carnage: { name: '유혈', cost: 2, type: 'attack', rarity: 'uncommon', stance: 'blood', sig: 'sword', ops: [{ op: 'dmg', v: 7, bloodScale: 3 }] },
    bloodNova: { name: '혈의 신성', cost: 2, type: 'attack', rarity: 'rare', stance: 'blood', sig: 'bloodmoon', ops: [{ op: 'spendBlood', v: 3 }, { op: 'dmg', v: 14, all: true }] },
    veinCut: { name: '정맥 베기', cost: 1, type: 'attack', rarity: 'common', stance: 'blood', sig: 'sword', ops: [{ op: 'dmg', v: 4 }, { op: 'st', who: 'foe', key: 'bleed', v: 4 }, { op: 'blood', v: 2 }] },
    redMist: { name: '붉은 안개', cost: 1, type: 'skill', rarity: 'common', stance: 'blood', sig: 'shield', ops: [{ op: 'blk', v: 8 }, { op: 'st', who: 'foe', key: 'bleed', v: 2 }] },
    hemorrhage: { name: '대출혈', cost: 2, type: 'attack', rarity: 'rare', stance: 'blood', sig: 'bloodslash', ops: [{ op: 'dmg', v: 6 }, { op: 'st', who: 'foe', key: 'bleed', v: 7 }] },
    bloodPactEdge: { name: '혈맹의 칼날', cost: 2, type: 'attack', rarity: 'rare', stance: 'blood', sig: 'sword', ops: [{ op: 'dmg', v: 11, bloodScale: 2, bloodPierce: 6 }, { op: 'hpx', v: 2 }] },
    feast: { name: '향연', cost: 2, type: 'attack', rarity: 'uncommon', stance: 'blood', sig: 'bloodritual', ops: [{ op: 'dmg', v: 6, all: true }, { op: 'heal', v: 5 }] },

    /* ── 성좌 (22) ── */
    /* v6.2 — 성좌 기본 덱에도 별자리 QTE가 있도록 코스트 2로 상향 (QTE 판정 대상) */
    starStrike: { name: '성운 타격', cost: 2, type: 'attack', rarity: 'basic', stance: 'star', sig: 'star', ops: [{ op: 'dmg', v: 15 }, { op: 'st', who: 'me', key: 'res', v: 1 }] },
    starlight: { name: '별빛', cost: 0, type: 'skill', rarity: 'basic', stance: 'star', sig: 'star', ops: [{ op: 'st', who: 'me', key: 'res', v: 2 }] },
    galaxy: { name: '은하수', cost: 1, type: 'skill', rarity: 'basic', stance: 'star', sig: 'star', ops: [{ op: 'draw', v: 2 }, { op: 'st', who: 'me', key: 'res', v: 1 }] },
    meteor: { name: '유성', cost: 2, type: 'attack', rarity: 'common', stance: 'star', sig: 'star', ops: [{ op: 'dmg', v: 18 }] },
    manaCycle: { name: '마나 순환', cost: 1, type: 'skill', rarity: 'uncommon', stance: 'star', sig: 'star', ops: [{ op: 'eng', v: 2 }, { op: 'draw', v: 1 }] },
    condense: { name: '응축', cost: 1, type: 'skill', rarity: 'common', stance: 'star', sig: 'shield', ops: [{ op: 'blk', v: 5 }, { op: 'st', who: 'me', key: 'res', v: 1 }] },
    starEye: { name: '성좌의 눈', cost: 2, type: 'attack', rarity: 'uncommon', stance: 'star', sig: 'star', ops: [{ op: 'dmg', v: 8 }, { op: 'draw', v: 2 }] },
    starRain: { name: '유성우', cost: 2, type: 'attack', rarity: 'uncommon', stance: 'star', sig: 'star', ops: [{ op: 'dmg', v: 5, hits: 2, all: true }] },
    timeWarp: { name: '시간 왜곡', cost: 1, type: 'skill', rarity: 'rare', stance: 'star', sig: 'star', exhaust: true, ops: [{ op: 'draw', v: 3 }, { op: 'eng', v: 1 }] },
    starJudgment: { name: '별의 심판', cost: 3, type: 'attack', rarity: 'rare', stance: 'star', sig: 'star', ops: [{ op: 'dmg', v: 18 }, { op: 'st', who: 'me', key: 'res', v: 2 }] },
    resonanceBurst: { name: '공명 폭발', cost: 1, type: 'attack', rarity: 'uncommon', stance: 'star', sig: 'star', ops: [{ op: 'dmg', v: 7, resScale: 6 }] },
    astralVeil: { name: '성운의 장막', cost: 2, type: 'skill', rarity: 'rare', stance: 'star', sig: 'shield', ops: [{ op: 'blk', v: 10 }, { op: 'draw', v: 1 }, { op: 'st', who: 'me', key: 'res', v: 1 }] },
    /* v6 신규 성좌 */
    cometCall: { name: '혜성 소환', cost: 1, type: 'attack', rarity: 'common', stance: 'star', sig: 'star', ops: [{ op: 'dmg', v: 8, chainScale: 4 }] },
    weave: { name: '성좌 엮기', cost: 1, type: 'skill', rarity: 'common', stance: 'star', sig: 'star', retain: true, ops: [{ op: 'draw', v: 1 }, { op: 'st', who: 'me', key: 'res', v: 1 }] },
    astralStep: { name: '별걸음', cost: 0, type: 'skill', rarity: 'common', stance: 'star', sig: 'star', ops: [{ op: 'blk', v: 4 }, { op: 'st', who: 'me', key: 'res', v: 1 }] },
    novaPulse: { name: '신성 맥동', cost: 2, type: 'attack', rarity: 'uncommon', stance: 'star', sig: 'star', ops: [{ op: 'dmg', v: 6, hits: 2, all: true, chainScale: 2 }] },
    starChart: { name: '성도', cost: 1, type: 'skill', rarity: 'uncommon', stance: 'star', sig: 'draw', exhaust: true, ops: [{ op: 'draw', v: 2 }, { op: 'st', who: 'me', key: 'res', v: 2 }] },
    orbitGuard: { name: '궤도 방벽', cost: 2, type: 'skill', rarity: 'common', stance: 'star', sig: 'shield', ops: [{ op: 'blk', v: 12 }, { op: 'st', who: 'me', key: 'res', v: 1 }] },
    zenith: { name: '천정', cost: 3, type: 'attack', rarity: 'rare', stance: 'star', sig: 'starbolt', ops: [{ op: 'dmg', v: 12, resScale: 9 }] },
    prismShot: { name: '프리즘 사격', cost: 2, type: 'attack', rarity: 'uncommon', stance: 'star', sig: 'star', ops: [{ op: 'dmg', v: 5, hits: 3 }, { op: 'st', who: 'foe', key: 'mark', v: 1 }] },
    eclipse: { name: '월식', cost: 1, type: 'skill', rarity: 'uncommon', stance: 'star', sig: 'star', ops: [{ op: 'st', who: 'foe', key: 'weak', v: 2, all: true }, { op: 'st', who: 'me', key: 'res', v: 1 }] },
    chainNova: { name: '연쇄 신성', cost: 2, type: 'attack', rarity: 'rare', stance: 'star', sig: 'galaxy', ops: [{ op: 'dmg', v: 8, chainScale: 7 }] },

    /* ── 기갑 (22) ── */
    snipe: { name: '저격', cost: 2, type: 'attack', rarity: 'basic', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 18 }] },
    markShot: { name: '표식 사격', cost: 1, type: 'attack', rarity: 'basic', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 7 }, { op: 'st', who: 'foe', key: 'mark', v: 2 }] },
    cover: { name: '엄폐', cost: 1, type: 'skill', rarity: 'basic', stance: 'iron', sig: 'shield', ops: [{ op: 'blk', v: 10 }] },
    reload: { name: '장전', cost: 1, type: 'skill', rarity: 'common', stance: 'iron', sig: 'crosshair', ops: [{ op: 'ammo', v: 2 }, { op: 'draw', v: 1 }] },
    pierceShot: { name: '관통 사격', cost: 2, type: 'attack', rarity: 'common', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 12, pierce: true }] },
    rapidFire: { name: '연사', cost: 1, type: 'attack', rarity: 'common', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 4, hits: 3 }] },
    ironArmor: { name: '철갑', cost: 2, type: 'skill', rarity: 'uncommon', stance: 'iron', sig: 'shield', ops: [{ op: 'blk', v: 12 }, { op: 'draw', v: 1 }] },
    preciseShot: { name: '정밀 사격', cost: 3, type: 'attack', rarity: 'rare', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 29 }] },
    hound: { name: '사냥개', cost: 1, type: 'skill', rarity: 'common', stance: 'iron', sig: 'crosshair', ops: [{ op: 'st', who: 'foe', key: 'mark', v: 3 }] },
    executeShot: { name: '처형 사격', cost: 2, type: 'attack', rarity: 'uncommon', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 13, markedBonus: true }] },
    trench: { name: '진지 구축', cost: 1, type: 'skill', rarity: 'common', stance: 'iron', sig: 'shield', ops: [{ op: 'blk', v: 8 }, { op: 'nextEng', v: 1 }] },
    pointShot: { name: '일점 사격', cost: 3, type: 'attack', rarity: 'rare', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 11, hits: 2 }] },
    /* v6 신규 기갑 */
    magDump: { name: '전탄 사격', cost: 2, type: 'attack', rarity: 'rare', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 6, ammoAll: true }, { op: 'heat', v: 14 }] },
    coolant: { name: '냉각재', cost: 1, type: 'skill', rarity: 'common', stance: 'iron', sig: 'shield', ops: [{ op: 'heat', v: -35 }, { op: 'blk', v: 6 }] },
    overclock: { name: '과급', cost: 0, type: 'skill', rarity: 'uncommon', stance: 'iron', sig: 'flame', ops: [{ op: 'heat', v: 25 }, { op: 'eng', v: 2 }] },
    thermite: { name: '테르밋', cost: 1, type: 'attack', rarity: 'common', stance: 'iron', sig: 'flame', ops: [{ op: 'dmg', v: 6 }, { op: 'st', who: 'foe', key: 'burn', v: 4 }] },
    railShot: { name: '레일 사격', cost: 3, type: 'attack', rarity: 'rare', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 16, pierce: true, ammo: 1 }] },
    suppress: { name: '제압 사격', cost: 1, type: 'skill', rarity: 'common', stance: 'iron', sig: 'crosshair', ops: [{ op: 'st', who: 'foe', key: 'mark', v: 2, all: true }, { op: 'heat', v: 8 }] },
    braceShot: { name: '견착 사격', cost: 1, type: 'attack', rarity: 'common', stance: 'iron', sig: 'crosshair', ops: [{ op: 'blk', v: 5 }, { op: 'dmg', v: 6 }, { op: 'ammo', v: 1 }] },
    flashbang: { name: '섬광탄', cost: 1, type: 'skill', rarity: 'uncommon', stance: 'iron', sig: 'sparkle', ops: [{ op: 'st', who: 'foe', key: 'weak', v: 2, all: true }, { op: 'ammo', v: 1 }] },
    headshot: { name: '헤드샷', cost: 2, type: 'attack', rarity: 'uncommon', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 10, markedBonus: true, ammo: 1 }] },
    scatter: { name: '산탄', cost: 1, type: 'attack', rarity: 'common', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 4, hits: 2, all: true }] },

    /* ── 방해 카드 (전투 중 삽입 · 태워야 풀린다) ── */
    burnMark: { name: '화상 낙인', cost: 1, type: 'curse', rarity: 'curse', stance: 'any', sig: 'flame', curse: true, ops: [{ op: 'hpx', v: 2 }] },
    hexBrand: { name: '저주의 표', cost: 1, type: 'curse', rarity: 'curse', stance: 'any', sig: 'skull', curse: true, ops: [{ op: 'st', who: 'me', key: 'weak', v: 1 }] },
    frostbite: { name: '동상', cost: 1, type: 'curse', rarity: 'curse', stance: 'any', sig: 'crystal', curse: true, ops: [{ op: 'hpx', v: 1 }, { op: 'heat', v: -10 }] }
  };

  /* ───────────────────── 증폭의 오브 부가효과 ───────────────────── */
  const ampExtras = [
    { id: 'draw1', name: '드로우 +1', ops: [{ op: 'draw', v: 1 }], tag: 'draw' },
    { id: 'bleed2', name: '출혈 +2', ops: [{ op: 'st', who: 'foe', key: 'bleed', v: 2 }], tag: 'bleed' },
    { id: 'mark2', name: '표식 +2', ops: [{ op: 'st', who: 'foe', key: 'mark', v: 2 }], tag: 'mark' },
    { id: 'res1', name: '공명 +1', ops: [{ op: 'st', who: 'me', key: 'res', v: 1 }], tag: 'res' },
    { id: 'eng1', name: '에너지 +1', ops: [{ op: 'eng', v: 1 }], tag: 'energy' },
    { id: 'blk4', name: '방어 +4', ops: [{ op: 'blk', v: 4 }], tag: 'block' },
    { id: 'heat8', name: '과열 +8', ops: [{ op: 'heat', v: 8 }], tag: 'heat' },
    { id: 'blood2', name: '혈기 +2', ops: [{ op: 'blood', v: 2 }], tag: 'blood' }
  ];

  /* ───────────────────── 변질의 오브 — 속성 재굴림 ───────────────────── */
  const affixes = [
    { id: 'bloodpact', name: '혈맹', desc: '사용 시 출혈 2 부여', ops: [{ op: 'st', who: 'foe', key: 'bleed', v: 2 }] },
    { id: 'starmark', name: '성흔', desc: '사용 시 공명 +1', ops: [{ op: 'st', who: 'me', key: 'res', v: 1 }] },
    { id: 'aim', name: '조준', desc: '사용 시 표식 2 부여', ops: [{ op: 'st', who: 'foe', key: 'mark', v: 2 }] },
    { id: 'duel', name: '결전', desc: '체력 50% 이하일 때 이 카드 피해 2배', ops: [], flag: 'duel' },
    { id: 'light', name: '경량', desc: '코스트 -1', ops: [], cost: -1 },
    { id: 'overload', name: '과부하', desc: '피해 +5, 코스트 +1', ops: [{ op: 'dmg', v: 5 }], cost: 1 },
    { id: 'chain', name: '연쇄', desc: '사용 시 1장 드로우', ops: [{ op: 'draw', v: 1 }] },
    { id: 'aegis', name: '수호', desc: '사용 시 방어 5', ops: [{ op: 'blk', v: 5 }] },
    { id: 'madness', name: '광기', desc: '피해 +4, 사용 시 체력 2 상실', ops: [{ op: 'dmg', v: 4 }, { op: 'hpx', v: 2 }] },
    { id: 'echo', name: '메아리', desc: '코스트 -1, 방어 -3', ops: [{ op: 'blk', v: -3 }], cost: -1 },
    { id: 'kindle', name: '발화', desc: '화상 3 부여, 코스트 +0', ops: [{ op: 'st', who: 'foe', key: 'burn', v: 3 }] },
    { id: 'bloodline', name: '혈통', desc: '사용 시 혈기 +2', ops: [{ op: 'blood', v: 2 }] }
  ];

  /* ───────────────────── 타락의 오브 — 대박 / 부작용 ───────────────────── */
  const boons = [
    { id: 'double', name: '2회 재발동', desc: '이 카드의 효과가 1회 더 발동 (공명과 중첩)', tier: 3 },
    { id: 'killEnergy', name: '처치 시 마나 +2', desc: '적을 처치하면 에너지 +2', tier: 2 },
    { id: 'dmgDouble', name: '피해 2배', desc: '이 카드의 피해 2배', tier: 3 },
    { id: 'costZero', name: '코스트 0', desc: '이 카드의 코스트 0', tier: 3 },
    { id: 'draw2', name: '전개', desc: '사용 시 카드 2장 드로우', tier: 2 },
    { id: 'critAlways', name: '확정 치명타', desc: '이 카드는 항상 치명타 (피해 2배)', tier: 3 },
    { id: 'pierce', name: '관통', desc: '방어를 무시한다', tier: 2 },
    { id: 'str2', name: '힘 +2', desc: '사용 시 힘 +2', tier: 2 },
    { id: 'bloodGush', name: '혈분출', desc: '사용 시 혈기 +3', tier: 2 }
  ];
  const curses = [
    { id: 'costUp', name: '코스트 +1', desc: '코스트 +1', tier: 1 },
    { id: 'exhaust', name: '소멸', desc: '사용 후 소멸', tier: 1 },
    { id: 'selfHp', name: '대가', desc: '사용 시 체력 3 상실', tier: 1 },
    { id: 'curseMark', name: '저주 변질', desc: '사용 시 표식 1 (내게도 약화 1)', tier: 1 },
    { id: 'discard', name: '산화', desc: '사용 시 무작위 카드 1장 버림', tier: 1 },
    { id: 'heatUp', name: '과열', desc: '사용 시 과열 +18', tier: 1 }
  ];

  /* ───────────────────────── 오브 정의 ───────────────────────── */
  const orbs = {
    evolution: { id: 'evolution', name: '진화의 오브', eng: 'Evolution Orb', sig: 'orbEvo', hue: 205, desc: '카드 수치를 영구 강화하거나 코스트를 낮춘다 (슬롯 1)' },
    amplify: { id: 'amplify', name: '증폭의 오브', eng: 'Amplify Orb', sig: 'orbAmp', hue: 135, desc: '보조 효과를 덧붙인다 (카드당 2회 · 슬롯 1)' },
    transmute: { id: 'transmute', name: '변질의 오브', eng: 'Transmute Orb', sig: 'orbTrans', hue: 275, desc: '카드 속성·발동 조건을 재굴림한다 (슬롯 1)' },
    split: { id: 'split', name: '분열의 오브', eng: 'Split Orb', sig: 'orbSplit', hue: 45, desc: '개조된 카드를 1장 복제한다 (슬롯 0 · 원본 개조 필요)' },
    corrupt: { id: 'corrupt', name: '타락의 오브', eng: 'Corrupt Orb', sig: 'skull', hue: 350, desc: '사기 옵션 2개 vs 부작용 — 도박 (카드당 1회 · 슬롯 1)' },
    awaken: { id: 'awaken', name: '각성의 오브', eng: 'Awaken Orb', sig: 'awaken', hue: 52, desc: '카드를 즉시 QTE 각성시킨다 — QTE 등급 +1 · 보너스 +10% (카드당 1회)' },
    refine: { id: 'refine', name: '연마의 오브', eng: 'Refine Orb', sig: 'shard', hue: 190, desc: '슬롯을 늘리고 QTE 보너스를 +10% 높인다 (최대 3회)' }
  };
  const ORB_IDS = ['evolution', 'amplify', 'transmute', 'split', 'corrupt', 'awaken', 'refine'];
  const MOD_SLOTS = 8;              // 카드 하나에 바를 수 있는 최대 개조 횟수
  const AWAKEN_AT = 2;              // 개조 2회부터 QTE 각성

  /* ───────────────────────── 구역 테마 (7 + 최종) ─────────────────────────
   * 1~7구역의 순서는 시드마다 셔플된다. 난이도는 '몇 번째 구역인가'(depth)로만 오른다.
   */
  const ZONE_THEMES = {
    wall: {
      id: 'wall', name: '잿빛 성벽', sub: 'THE ASHEN WALL',
      lore: '무너진 성벽이 끝없이 이어진다. 여기서 죽은 자들이 아직 성문을 지킨다.',
      palette: { a: '#0d1117', b: '#2b3440', c: '#8b98a8', glow: '#9fb4c8', fog: '#5a6675', accent: '#c8d6e2' },
      env: {
        id: 'fortify', name: '성벽의 수호', text: '모든 적이 전투 시작 시 방어 8, 매 턴 방어 3을 얻는다 — 방어를 찢어야 본체가 닿는다.',
        startBlock: 8, blockPerTurn: 3
      },
      pool: ['ghoulDog', 'marauder', 'shadowPriest', 'ashWraith'], elite: 'eliteHunter', boss: 'warden', range: [1, 2, 3], art: 'wall'
    },
    chapel: {
      id: 'chapel', name: '핏빛 예배당', sub: 'THE CRIMSON CHAPEL',
      lore: '기도 대신 피를 올리는 성당. 성가대의 목소리는 젖은 소리다.',
      palette: { a: '#160508', b: '#3d0d18', c: '#b3273f', glow: '#ff5b7a', fog: '#7a2233', accent: '#ffc0cd' },
      env: {
        id: 'bloodMass', name: '피의 성찬', text: '출혈 피해 +50%, 출혈 부여 시 +1중첩. 출혈 3중첩 이상인 적이 있으면 내 턴 시작 시 체력 2 회복.',
        bleedAmp: 1.5, bleedBonus: 1, bleedRegen: true
      },
      pool: ['bloodAcolyte', 'crimsonChoir', 'ghoulDog', 'shadowPriest'], elite: 'bloodMatron', boss: 'bloodSaint', range: [1, 2, 3], art: 'chapel'
    },
    frost: {
      id: 'frost', name: '서리 성좌', sub: 'THE FROZEN CONSTELLATION',
      lore: '별이 얼어붙은 회랑. 숨을 내쉴 때마다 별가루가 맺힌다.',
      palette: { a: '#06101c', b: '#123047', c: '#7fc4ff', glow: '#b3e6ff', fog: '#3f6f8f', accent: '#dff4ff' },
      env: {
        id: 'starlit', name: '별의 서리', text: '매 턴 시작 공명 +1 (최대 4). 대신 턴 시작마다 체력 1을 잃는다 (동상).',
        resPlus: 1, resCap: 4, frostTick: 1
      },
      pool: ['frostRevenant', 'starWraith', 'crystalGolem', 'iceOracle'], elite: 'frostColossus', boss: 'constellation', range: [2, 3, 4], art: 'frost'
    },
    forge: {
      id: 'forge', name: '용광로 지대', sub: 'THE GREAT FORGE',
      lore: '꺼지지 않는 화로. 쇠가 녹고, 녹은 쇠가 다시 사람을 삼킨다.',
      palette: { a: '#170a04', b: '#4a1a08', c: '#ff8a3c', glow: '#ffc46b', fog: '#7a3a12', accent: '#ffe0b0' },
      env: {
        id: 'overheat', name: '과열', text: '모든 유닛이 턴 종료 시 화상 2. 내 공격 카드마다 과열 +3 (기갑은 +6).',
        burnTick: 2, heatOnAttack: 3
      },
      pool: ['slagGolem', 'emberSmith', 'marauder', 'ashWraith'], elite: 'forgeChampion', boss: 'forgeTyrant', range: [3, 4, 5], art: 'forge'
    },
    venom: {
      id: 'venom', name: '독기 늪', sub: 'THE MIRE',
      lore: '발이 빠지고 숨이 무거워진다. 늪은 천천히, 아주 천천히 너를 삼킨다.',
      palette: { a: '#06120a', b: '#16351f', c: '#6fbf73', glow: '#a8e6a0', fog: '#2f5a38', accent: '#d6ffd2' },
      env: {
        id: 'plague', name: '역병의 공기', text: '매 턴 시작 모든 적에게 중독 2. 대신 내 회복 효과가 50%로 줄어든다.',
        venom: 2, healCut: 0.5
      },
      pool: ['plagueCrawler', 'hexWeaver', 'abyssFeeder', 'ashWraith'], elite: 'plagueSaint', boss: 'plagueMother', range: [4, 5, 6], art: 'venom'
    },
    abyss: {
      id: 'abyss', name: '심연 균열', sub: 'THE ABYSSAL RIFT',
      lore: '땅이 갈라지고 그 틈으로 무언가가 올라온다. 껍질을 벗겨야 심장이 나온다.',
      palette: { a: '#0a0514', b: '#241040', c: '#a06bff', glow: '#d3b0ff', fog: '#4a2a7a', accent: '#e6d6ff' },
      env: {
        id: 'carapace', name: '껍질', text: '모든 적이 껍질 4를 두르고 시작한다. 피해 횟수로 껍질을 벗겨야 본체에 피해가 들어간다. 적이 죽으면 6 피해를 남긴다.',
        shellStart: 4, deathBurst: 6
      },
      pool: ['voidHusk', 'abyssHound', 'voidEye', 'abyssFeeder'], elite: 'rimWarden', boss: 'abyssLord', range: [4, 5, 6], art: 'abyss'
    },
    gold: {
      id: 'gold', name: '황금 성전', sub: 'THE GILDED TEMPLE',
      lore: '모든 것이 금이다. 시간도 금으로 값을 매긴다 — 느리면 네 피가 값이 된다.',
      palette: { a: '#140f04', b: '#3f3008', c: '#ffce54', glow: '#ffe9a8', fog: '#7a6018', accent: '#fff6cf' },
      env: {
        id: 'greed', name: '탐욕의 시간', text: '3턴마다 모든 적이 힘 +2와 방어 6을 얻는다. 대신 골드 획득 +50%.',
        greedTick: 3, goldMul: 1.5
      },
      pool: ['goldSentinel', 'zealotBlade', 'fallenKnight', 'crystalGolem'], elite: 'goldInquisitor', boss: 'goldenHerald', range: [3, 4, 5], art: 'gold'
    },
    void: {
      id: 'void', name: '공허의 심장', sub: 'THE HOLLOW HEART · FINAL',
      lore: '모든 오브가 시작된 곳. 여기서 끝내지 못하면 심연은 다시 너를 낳는다.',
      palette: { a: '#05030a', b: '#1b0a2a', c: '#ff4d7a', glow: '#ffd479', fog: '#431a4d', accent: '#ffe6f0' },
      env: {
        id: 'hollow', name: '공허의 박동', text: '모든 적이 껍질 2로 시작한다. 최종 보스는 껍질 5 — 다단히트로 벗겨라. 격파하면 진엔딩.',
        shellStart: 1, enrage: 0, final: true
      },
      pool: ['voidHusk', 'abyssHound', 'voidEye', 'abyssEcho'], elite: 'rimWarden', boss: 'voidHeart', range: [6, 7, 8], art: 'void'
    }
  };
  const THEME_DEPTH_ORDER = ['wall', 'chapel', 'frost', 'forge', 'venom', 'abyss', 'gold'];

  /* ───────────────────────── 적 ─────────────────────────
   * gimmick: shell(껍질) · counter(공격 N회마다 반격) · enrage(턴마다 힘) · supporter(아군 치유) · armorPerTurn(방어) · hex(방해 카드 삽입)
   */
  const enemies = {
    /* ── 성벽 ── */
    ghoulDog: { name: '부패한 사냥개', sig: 'claw', hp: [34, 38], tier: 'normal',
      pattern: [{ atk: { v: 8 }, text: '물어뜯기' }, { atk: { v: 4, hits: 2 }, stFoe: { key: 'bleed', v: 2 }, text: '핏빛 발톱' }, { atk: { v: 10 }, text: '덮치기' }] },
    marauder: { name: '성벽 약탈자', sig: 'axe', hp: [40, 46], tier: 'normal', gimmick: { armorPerTurn: 4 },
      pattern: [{ atk: { v: 11 }, text: '도끼 강타' }, { blk: 9, stSelf: { key: 'thorns', v: 2 }, text: '가시 방패' }, { atk: { v: 13 }, text: '분쇄' }] },
    shadowPriest: { name: '그림자 사도', sig: 'candle', hp: [36, 40], tier: 'normal', gimmick: { hex: 'hexBrand' },
      pattern: [{ stFoe: { key: 'weak', v: 2 }, text: '불경한 기도' }, { atk: { v: 10 }, text: '저주 손길' }, { atk: { v: 7 }, stFoe: { key: 'curse', v: 1 }, text: '저주 세례' }] },
    ashWraith: { name: '잿빛 망령', sig: 'ghost', hp: [32, 36], tier: 'normal',
      pattern: [{ atk: { v: 7 }, stFoe: { key: 'bleed', v: 2 }, text: '잿빛 손톱' }, { atk: { v: 9, pierce: true }, text: '영혼 관통' }] },
    eliteHunter: { name: '머리 사냥꾼', sig: 'skull', hp: [92, 100], tier: 'elite', gimmick: { counter: 3 },
      pattern: [{ atk: { v: 15 }, text: '참수' }, { blk: 10, stSelf: { key: 'thorns', v: 3 }, text: '가시 갑주' }, { atk: { v: 5, hits: 3 }, text: '연쇄 베기' }, { atk: { v: 17, pierce: true }, text: '방패 부수기' }] },

    warden: { name: '성흔의 파수꾼', title: '성벽의 끝', sig: 'chalice', hp: [140, 140], tier: 'boss', gimmick: { armorPerTurn: 3 },
      desc: '거대한 성흔을 두른 갑주. 강타 뒤에는 반드시 성흔 폭발이 온다.',
      pattern: [
        { atk: { v: 13 }, text: '강타' },
        { blk: 10, stFoe: { key: 'weak', v: 2 }, text: '성벽 수비' },
        { atk: { v: 5, hits: 3 }, text: '연격' },
        { atk: { v: 22, pierce: true }, text: '성흔 폭발' }
      ],
      phase2: { hpPct: 0.5, pattern: [
        { atk: { v: 5, hits: 3 }, text: '광란 연격' },
        { atk: { v: 26, pierce: true }, text: '성흔 폭발' },
        { blk: 14, stSelf: [{ key: 'str', v: 3 }, { key: 'thorns', v: 3 }], text: '각성' },
        { atk: { v: 15 }, text: '강타' }
      ], text: '성흔이 타오른다 — 포효' }
    },

    /* ── 예배당 ── */
    bloodAcolyte: { name: '피의 사제', sig: 'chalice', hp: [42, 46], tier: 'normal',
      pattern: [{ atk: { v: 7 }, stFoe: { key: 'bleed', v: 3 }, text: '성혈 채찍' }, { atk: { v: 5, hits: 2 }, text: '참회' }, { stSelf: { key: 'str', v: 2 }, text: '피의 맹세' }] },
    crimsonChoir: { name: '진홍 성가대', sig: 'candle', hp: [38, 42], tier: 'normal', gimmick: { supporter: 8 },
      pattern: [{ healAll: 8, text: '피의 성가' }, { atk: { v: 6 }, stFoe: { key: 'weak', v: 1 }, text: '불협화음' }, { blkAll: 8, text: '성가대의 방벽' }] },
    bloodMatron: { name: '핏빛 어머니', sig: 'heart', hp: [94, 102], tier: 'elite', gimmick: { counter: 2 },
      pattern: [{ atk: { v: 5, hits: 3 }, stFoe: { key: 'bleed', v: 2 }, text: '수많은 손' }, { healAll: 12, stSelf: { key: 'str', v: 2 }, text: '피의 만찬' }, { atk: { v: 16, pierce: true }, text: '심장 적출' }] },
    bloodSaint: { name: '성혈의 대사제', title: '피의 성찬', sig: 'chalice', hp: [160, 160], tier: 'boss', gimmick: { counter: 3 },
      desc: '자신의 피를 나눠주는 성자. 나눠줄수록 강해진다.',
      pattern: [
        { atk: { v: 12 }, stFoe: { key: 'bleed', v: 3 }, text: '성혈 세례' },
        { blk: 16, healSelf: 14, text: '성찬' },
        { atk: { v: 6, hits: 3 }, text: '참회의 채찍' },
        { atk: { v: 24, pierce: true }, stSelf: { key: 'str', v: 2 }, text: '피의 기적' }
      ],
      phase2: { hpPct: 0.5, pattern: [
        { atk: { v: 7, hits: 4 }, stFoe: { key: 'bleed', v: 4 }, text: '순교' },
        { atk: { v: 30, pierce: true }, text: '성혈 폭발' },
        { healSelf: 22, stSelf: [{ key: 'str', v: 3 }, { key: 'thorns', v: 3 }], text: '재림' },
        { atk: { v: 14 }, stFoe: { key: 'weak', v: 2 }, text: '이단 심문' }
      ], text: '성혈이 끓는다 — 순교자' }
    },

    /* ── 성좌 ── */
    starWraith: { name: '별빛 망령', sig: 'eye', hp: [44, 48], tier: 'normal',
      pattern: [{ atk: { v: 12 }, text: '별빛 낙하' }, { blk: 10, stFoe: { key: 'curse', v: 1 }, text: '성좌의 속삭임' }, { atk: { v: 9, hits: 2 }, text: '쌍성' }] },
    frostRevenant: { name: '서리 망자', sig: 'crystal', hp: [46, 50], tier: 'normal', gimmick: { shell: 2 },
      pattern: [{ atk: { v: 8 }, stFoe: { key: 'mark', v: 2 }, text: '서리 손톱' }, { atk: { v: 11, pierce: true }, text: '동결 관통' }, { blk: 12, text: '빙벽' }] },
    iceOracle: { name: '얼음 예언자', sig: 'star', hp: [42, 46], tier: 'normal', gimmick: { supporter: 7 },
      pattern: [{ healAll: 7, text: '별의 축복' }, { atk: { v: 8 }, stFoe: { key: 'weak', v: 2 }, text: '서릿발' }, { shellAll: 2, text: '빙갑 부여' }] },
    crystalGolem: { name: '수정 골렘', sig: 'crystal', hp: [52, 58], tier: 'normal', gimmick: { shell: 5 },
      pattern: [{ blk: 14, stSelf: { key: 'thorns', v: 3 }, text: '수정 갑주' }, { atk: { v: 18 }, text: '암석 주먹' }, { atk: { v: 8, hits: 2 }, text: '파편 세례' }] },
    twinEnd: { name: '쌍둥이 종결자', sig: 'crossed', hp: [94, 102], tier: 'elite', gimmick: { counter: 3 },
      pattern: [{ atk: { v: 5, hits: 4 }, text: '교차 베기' }, { blk: 8, stSelf: { key: 'str', v: 3 }, text: '쌍둥이 각성' }, { atk: { v: 19, pierce: true }, text: '쌍검 관통' }, { blk: 12, atk: { v: 10 }, text: '방패 돌격' }] },
    frostColossus: { name: '서리 거상', sig: 'crystal', hp: [100, 108], tier: 'elite', gimmick: { shell: 6, armorPerTurn: 4 },
      pattern: [{ atk: { v: 17 }, text: '빙하 강타' }, { blk: 20, shellSelf: 3, text: '빙갑 재생' }, { atk: { v: 7, hits: 3 }, stFoe: { key: 'weak', v: 2 }, text: '고드름 세례' }] },
    constellation: { name: '침묵의 성좌', title: '별을 삼킨 자', sig: 'constellation', hp: [155, 155], tier: 'boss', gimmick: { shell: 3 },
      desc: '별을 삼킨 술사. 공명을 흡수하고, 매 주기마다 유성을 떨어뜨린다.',
      pattern: [
        { atk: { v: 11 }, stFoe: [{ key: 'weak', v: 2 }, { key: 'curse', v: 1 }], text: '별의 속삭임' },
        { blk: 16, stSelf: { key: 'thorns', v: 3 }, text: '성좌의 방벽' },
        { atk: { v: 6, hits: 3 }, text: '유성 소나기' },
        { atk: { v: 26, pierce: true }, text: '낙하하는 별' }
      ],
      phase2: { hpPct: 0.5, pattern: [
        { atk: { v: 30, pierce: true }, text: '궤도 붕괴' },
        { blk: 12, stSelf: [{ key: 'str', v: 4 }, { key: 'thorns', v: 4 }], text: '성좌 각성' },
        { atk: { v: 8, hits: 3 }, text: '성진' },
        { atk: { v: 18 }, stFoe: [{ key: 'weak', v: 2 }, { key: 'curse', v: 1 }], text: '침묵' }
      ], text: '회랑이 뒤집힌다 — 성좌 강림' }
    },

    /* ── 용광로 ── */
    slagGolem: { name: '슬래그 골렘', sig: 'axe', hp: [50, 56], tier: 'normal', gimmick: { counter: 3 },
      pattern: [{ atk: { v: 12 }, text: '쇳덩이 강타' }, { blk: 14, stSelf: { key: 'thorns', v: 3 }, text: '슬래그 갑주' }, { atk: { v: 5, hits: 2 }, stFoe: { key: 'burn', v: 3 }, text: '불똥' }] },
    emberSmith: { name: '불꽃 대장장이', sig: 'flame', hp: [46, 52], tier: 'normal', gimmick: { armorPerTurn: 6 },
      pattern: [{ atk: { v: 9 }, stFoe: { key: 'burn', v: 2 }, text: '망치질' }, { blkAll: 8, stSelf: { key: 'str', v: 1 }, text: '담금질' }, { atk: { v: 7, hits: 2 }, text: '집게 강타' }] },
    forgeChampion: { name: '화로의 투사', sig: 'axe', hp: [104, 112], tier: 'elite', gimmick: { enrage: 2 },
      pattern: [{ atk: { v: 6, hits: 2 }, stFoe: { key: 'burn', v: 3 }, text: '쌍망치' }, { blk: 18, stSelf: { key: 'str', v: 3 }, text: '담금질' }, { atk: { v: 20, pierce: true }, text: '용광로 강타' }] },
    forgeTyrant: { name: '용광로의 폭군', title: '쇠를 삼킨 왕', sig: 'crown', hp: [168, 168], tier: 'boss', gimmick: { enrage: 2, armorPerTurn: 3 },
      desc: '꺼지지 않는 화로의 주인. 열이 오를수록 미쳐간다.',
      pattern: [
        { atk: { v: 14 }, blk: 12, text: '쇳물 세례' },
        { atk: { v: 7, hits: 3 }, stFoe: { key: 'burn', v: 3 }, text: '불똥 난사' },
        { blk: 22, stSelf: [{ key: 'str', v: 3 }, { key: 'thorns', v: 3 }], text: '용광로 장갑' },
        { atk: { v: 30, pierce: true }, text: '심장 용해' }
      ],
      phase2: { hpPct: 0.55, pattern: [
        { atk: { v: 9, hits: 3 }, stFoe: { key: 'burn', v: 4 }, text: '쇳물 폭풍' },
        { atk: { v: 34, pierce: true }, text: '화산 강타' },
        { stSelf: { key: 'str', v: 5 }, blk: 18, text: '과열 폭주' },
        { atk: { v: 20 }, stFoe: { key: 'weak', v: 2 }, text: '재가 되어라' }
      ], text: '용광로가 터진다 — 과열' }
    },

    /* ── 독기 늪 ── */
    plagueCrawler: { name: '역병 기어다니는 것', sig: 'paw', hp: [46, 52], tier: 'normal', gimmick: { hex: 'burnMark' },
      pattern: [{ atk: { v: 8 }, stFoe: { key: 'burn', v: 2 }, text: '독니' }, { atk: { v: 4, hits: 3 }, text: '기어오르기' }, { stFoe: { key: 'weak', v: 2 }, text: '역병 안개' }] },
    hexWeaver: { name: '주문 직조자', sig: 'spiral', hp: [44, 48], tier: 'normal', gimmick: { hex: 'hexBrand', supporter: 6 },
      pattern: [{ healAll: 6, stFoe: { key: 'curse', v: 1 }, text: '역병 치유' }, { atk: { v: 9, pierce: true }, text: '독침' }, { blkAll: 7, text: '거미줄' }] },
    abyssFeeder: { name: '심연 포식자', sig: 'tentacle', hp: [48, 52], tier: 'normal',
      pattern: [{ stFoe: { key: 'bleed', v: 3 }, text: '핏빛 촉수' }, { atk: { v: 16, pierce: true }, text: '심연의 이빨' }, { atk: { v: 9 }, stFoe: { key: 'weak', v: 2 }, text: '공허의 숨결' }] },
    plagueSaint: { name: '역병의 성자', sig: 'skull', hp: [102, 110], tier: 'elite', gimmick: { supporter: 10, hex: 'hexBrand' },
      pattern: [{ healAll: 10, stFoe: { key: 'curse', v: 2 }, text: '역병 성찬' }, { atk: { v: 14 }, stFoe: { key: 'burn', v: 3 }, text: '독 성수' }, { shellAll: 2, blkAll: 6, text: '역병 껍질' }] },
    plagueMother: { name: '늪의 어머니', title: '썩어가는 자궁', sig: 'tentacle', hp: [165, 165], tier: 'boss', gimmick: { supporter: 10, hex: 'burnMark' },
      desc: '늪 자체가 그녀다. 낳고, 낳고, 또 낳는다.',
      pattern: [
        { atk: { v: 13 }, stFoe: { key: 'burn', v: 3 }, text: '독기 손아귀' },
        { healSelf: 18, shellSelf: 2, text: '재생' },
        { atk: { v: 7, hits: 3 }, stFoe: { key: 'weak', v: 2 }, text: '촉수 채찍' },
        { atk: { v: 28, pierce: true }, stFoe: { key: 'curse', v: 2 }, text: '늪의 포옹' }
      ],
      phase2: { hpPct: 0.5, pattern: [
        { atk: { v: 8, hits: 4 }, stFoe: { key: 'burn', v: 4 }, text: '역병 분만' },
        { atk: { v: 32, pierce: true }, text: '심연 늪' },
        { healSelf: 26, stSelf: [{ key: 'str', v: 3 }, { key: 'thorns', v: 4 }], text: '썩은 재림' },
        { atk: { v: 16 }, stFoe: [{ key: 'weak', v: 3 }, { key: 'curse', v: 2 }], text: '절망의 포자' }
      ], text: '늪이 끓어오른다 — 어머니의 진짜 모습' }
    },

    /* ── 심연 ── */
    voidHusk: { name: '공허의 껍질', sig: 'spiral', hp: [50, 54], tier: 'normal', gimmick: { shell: 3 },
      pattern: [{ atk: { v: 8, hits: 2 }, text: '껍질 강타' }, { blk: 14, shellSelf: 2, text: '껍질 재생' }, { atk: { v: 14, pierce: true }, text: '공허의 이빨' }] },
    voidEye: { name: '공허의 눈', sig: 'eye', hp: [48, 52], tier: 'normal',
      pattern: [{ stFoe: [{ key: 'weak', v: 2 }, { key: 'curse', v: 2 }], text: '공허의 시선' }, { atk: { v: 10, hits: 2 }, text: '공허 광선' }, { atk: { v: 10 }, stFoe: { key: 'bleed', v: 3 }, text: '핏빛 눈물' }] },
    abyssHound: { name: '심연 사냥개', sig: 'paw', hp: [44, 48], tier: 'normal',
      pattern: [{ atk: { v: 8, hits: 2 }, text: '연속 물기' }, { atk: { v: 23, pierce: true }, text: '심연 도약' }, { blk: 10, text: '그림자 엄폐' }] },
    fallenKnight: { name: '타락 성기사', sig: 'shield', hp: [56, 62], tier: 'normal', gimmick: { armorPerTurn: 4 },
      pattern: [{ atk: { v: 17 }, text: '타락 검격' }, { blk: 12, stSelf: { key: 'thorns', v: 4 }, text: '저주받은 갑주' }, { atk: { v: 21, pierce: true }, text: '성기사 돌진' }, { stSelf: { key: 'str', v: 2 }, text: '타락의 맹세' }] },
    rimWarden: { name: '균열의 파수', sig: 'scales', hp: [100, 108], tier: 'elite', gimmick: { shell: 3, counter: 3 },
      pattern: [{ atk: { v: 19, pierce: true }, text: '균열 심판' }, { blk: 18, shellSelf: 2, text: '균열 결계' }, { atk: { v: 5, hits: 4 }, text: '연속 처형' }, { stSelf: { key: 'str', v: 4 }, text: '파수 선언' }] },
    abyssLord: { name: '심연의 군주', title: '모든 오브의 근원', sig: 'crown', hp: [172, 172], tier: 'boss', gimmick: { shell: 4, enrage: 1 },
      desc: '모든 오브의 근원. 세 번의 예고 뒤 완전한 심연이 열린다.',
      pattern: [
        { atk: { v: 16 }, text: '심연의 손아귀' },
        { stFoe: [{ key: 'bleed', v: 4 }, { key: 'curse', v: 2 }], stSelf: { key: 'str', v: 2 }, text: '부패의 예고' },
        { blk: 20, stSelf: { key: 'thorns', v: 4 }, text: '심연의 껍질' },
        { atk: { v: 36, pierce: true }, text: '심연 개방' }
      ],
      phase2: { hpPct: 0.55, pattern: [
        { atk: { v: 7, hits: 3 }, text: '촉수 난타' },
        { atk: { v: 40, pierce: true }, text: '심연 개방' },
        { stSelf: [{ key: 'str', v: 5 }, { key: 'thorns', v: 4 }], blk: 16, text: '군주 강림' },
        { atk: { v: 20 }, stFoe: [{ key: 'weak', v: 2 }, { key: 'curse', v: 1 }], text: '절망' }
      ], text: '심연이 열린다 — 제2형태' }
    },

    /* ── 황금 ── */
    goldSentinel: { name: '황금 파수병', sig: 'seal', hp: [52, 58], tier: 'normal', gimmick: { shell: 4, armorPerTurn: 4 },
      pattern: [{ atk: { v: 11 }, blk: 10, text: '금빛 방패' }, { atk: { v: 6, hits: 2 }, text: '창 연격' }, { blk: 16, stSelf: { key: 'str', v: 2 }, text: '황금 결계' }] },
    zealotBlade: { name: '광신의 칼날', sig: 'sword', hp: [46, 52], tier: 'normal', gimmick: { enrage: 1 },
      pattern: [{ atk: { v: 9, hits: 2 }, text: '쌍검 난무' }, { atk: { v: 15, pierce: true }, text: '신앙 관통' }, { stSelf: { key: 'str', v: 3 }, text: '광신' }] },
    goldInquisitor: { name: '황금 심문관', sig: 'scales', hp: [104, 112], tier: 'elite', gimmick: { counter: 2, armorPerTurn: 4 },
      pattern: [{ atk: { v: 20, pierce: true }, text: '황금 심판' }, { blk: 20, stSelf: { key: 'thorns', v: 4 }, text: '심문 결계' }, { atk: { v: 4, hits: 4 }, text: '연속 처형' }, { stSelf: { key: 'str', v: 4 }, text: '탐욕 선언' }] },
    goldenHerald: { name: '황금의 전령', title: '값을 매기는 자', sig: 'crown', hp: [168, 168], tier: 'boss', gimmick: { shell: 3, counter: 3 },
      desc: '모든 것에 값을 매긴다. 네 목숨의 값도 이미 정해져 있다.',
      pattern: [
        { atk: { v: 15 }, stFoe: { key: 'mark', v: 2 }, text: '금빛 낙인' },
        { blk: 24, stSelf: [{ key: 'str', v: 3 }, { key: 'thorns', v: 3 }], text: '황금 성전' },
        { atk: { v: 8, hits: 3 }, text: '금화 세례' },
        { atk: { v: 32, pierce: true }, text: '값을 치러라' }
      ],
      phase2: { hpPct: 0.5, pattern: [
        { atk: { v: 9, hits: 4 }, stFoe: { key: 'mark', v: 3 }, text: '탐욕의 손' },
        { atk: { v: 36, pierce: true }, text: '전부 압수' },
        { blk: 20, stSelf: [{ key: 'str', v: 4 }, { key: 'thorns', v: 4 }], text: '무한 금고' },
        { atk: { v: 18 }, stFoe: [{ key: 'weak', v: 2 }, { key: 'curse', v: 2 }], text: '파산 선고' }
      ], text: '성전이 뒤집힌다 — 황금 강림' }
    },

    /* ── 최종 ── */
    abyssEcho: { name: '심연의 메아리', sig: 'spiral', hp: [54, 60], tier: 'normal', gimmick: { shell: 2 },
      pattern: [{ atk: { v: 9, hits: 2 }, text: '메아리 연타' }, { stFoe: [{ key: 'weak', v: 2 }, { key: 'curse', v: 1 }], text: '심연의 속삭임' }, { atk: { v: 25, pierce: true }, text: '심연의 외침' }] },
    voidHeart: { name: '공허의 심장', title: 'FINAL — 모든 것의 시작', sig: 'heart', hp: [178, 178], tier: 'boss', gimmick: { shell: 3, enrage: 1, counter: 3 },
      desc: '모든 오브가 여기서 태어났다. 심장이 멎으면 심연도 멎는다.',
      pattern: [
        { atk: { v: 16 }, stFoe: { key: 'burn', v: 3 }, text: '맥동' },
        { atk: { v: 9, hits: 3 }, text: '수축' },
        { blk: 26, shellSelf: 3, stSelf: { key: 'str', v: 3 }, text: '공허의 껍질' },
        { atk: { v: 34, pierce: true }, text: '심장 파열' }
      ],
      phase2: { hpPct: 0.5, pattern: [
        { atk: { v: 10, hits: 4 }, stFoe: [{ key: 'bleed', v: 3 }, { key: 'burn', v: 3 }], text: '전부 삼킨다' },
        { atk: { v: 40, pierce: true }, text: '공허 개방' },
        { stSelf: [{ key: 'str', v: 6 }, { key: 'thorns', v: 5 }], blk: 24, shellSelf: 3, text: '심장 각성' },
        { atk: { v: 24 }, stFoe: [{ key: 'weak', v: 3 }, { key: 'curse', v: 3 }], text: '무(無)' }
      ], text: '심장이 뒤집힌다 — 진짜 공허' }
    }
  };

  /* 보스 아트 키 — 8종 (없는 것은 기존 아트 재사용) */
  /* 존재하는 보스 아트만 매핑 — 신규 보스는 폴백 아트 + 구역 톤(필터)으로 구분한다 */
  const BOSS_ART = {
    warden: 'boss_warden', constellation: 'boss_constellation', abyssLord: 'boss_abyss'
  };
  const BOSS_ART_FALLBACK = {
    bloodSaint: 'boss_warden', forgeTyrant: 'boss_abyss', plagueMother: 'boss_abyss',
    goldenHerald: 'boss_constellation', voidHeart: 'boss_abyss'
  };

  const actDefs = [
    { act: 1, name: '잿빛 성벽', boss: 'warden', pool: ['ghoulDog', 'marauder', 'shadowPriest', 'ashWraith'], elite: 'eliteHunter' },
    { act: 2, name: '성좌의 회랑', boss: 'constellation', pool: ['starWraith', 'abyssFeeder', 'crystalGolem'], elite: 'twinEnd' },
    { act: 3, name: '심연의 바닥', boss: 'abyssLord', pool: ['fallenKnight', 'voidEye', 'abyssHound'], elite: 'eliteJudge' }
  ];

  /* ───────────────────────── 유물 ───────────────────────── */
  const relics = {
    bloodChalice: { id: 'bloodChalice', name: '피의 성배', sig: 'chalice', hue: 345, tier: 'common', desc: '적을 처치할 때마다 체력 3 회복' },
    crackedHourglass: { id: 'crackedHourglass', name: '균열의 모래시계', sig: 'hourglass', hue: 42, tier: 'rare', desc: '매 3턴째 턴 시작 시 에너지 +1' },
    taintedDie: { id: 'taintedDie', name: '타락한 주사위', sig: 'dice', hue: 280, tier: 'rare', desc: '카드를 낼 때 12% 확률로 도박 성공 — 그 카드의 피해 +50%' },
    thornMail: { id: 'thornMail', name: '가시 갑옷', sig: 'thorns', hue: 12, tier: 'uncommon', desc: '적이 공격할 때마다 그 적에게 피해 4 (방어 무시)' },
    manaCore: { id: 'manaCore', name: '마력 핵', sig: 'core', hue: 205, tier: 'uncommon', desc: '전투 첫 턴 시작 시 에너지 +1' },
    emberHeart: { id: 'emberHeart', name: '불타는 심장', sig: 'heart', hue: 18, tier: 'uncommon', desc: '체력 50% 이하일 때 주는 피해 +15%' },
    sigilShard: { id: 'sigilShard', name: '성흔 파편', sig: 'shard', hue: 265, tier: 'common', desc: '적에게 상태이상을 부여할 때마다 방어 2 획득' },
    greedRing: { id: 'greedRing', name: '탐욕의 반지', sig: 'ring', hue: 48, tier: 'common', desc: '골드 획득 +30% · 상점 가격 15% 할인' },
    ancientSkull: { id: 'ancientSkull', name: '고대의 해골', sig: 'skull', hue: 95, tier: 'rare', desc: '적을 처치할 때마다 에너지 +1' },
    warDrum: { id: 'warDrum', name: '전쟁의 북', sig: 'drum', hue: 355, tier: 'uncommon', desc: '매 턴 첫 공격 카드의 피해 +4' },
    wardenSeal: { id: 'wardenSeal', name: '수호자의 인장', sig: 'seal', hue: 195, tier: 'uncommon', desc: '매 턴 시작 시 방어 4 획득' },
    regenIdol: { id: 'regenIdol', name: '재생의 성물', sig: 'idol', hue: 140, tier: 'common', desc: '전투 승리 시 최대 체력의 8% 회복' },
    /* v6 */
    ironLung: { id: 'ironLung', name: '무쇠 폐', sig: 'core', hue: 30, tier: 'uncommon', desc: '과열이 80 이상일 때 방어 +4 (턴 시작)' },
    thirstBead: { id: 'thirstBead', name: '갈증의 염주', sig: 'shard', hue: 350, tier: 'uncommon', desc: '혈기가 6 이상이면 공격 피해 +15%' },
    starLens: { id: 'starLens', name: '성좌 렌즈', sig: 'star', hue: 265, tier: 'rare', desc: '공명 체인이 3에 닿을 때 방어 6 추가' },
    forgeTongs: { id: 'forgeTongs', name: '대장간 집게', sig: 'hammer', hue: 22, tier: 'common', desc: '분해로 얻는 파편 +40%' },
    shellCracker: { id: 'shellCracker', name: '껍질 파쇄기', sig: 'pierce', hue: 300, tier: 'rare', desc: '껍질에 들어가는 피해가 40%→65%로 오른다' }
  };
  const RELIC_IDS = Object.keys(relics);

  /* ───────────────────────── 이벤트 ───────────────────────── */
  const events = [
    {
      id: 'altar', title: '피의 제단', text: '메마른 제단 위에 오브가 맥동한다. 받으려면 피를 바쳐야 한다.',
      choices: [
        { label: '피를 바친다 (체력 12% 상실, 타락의 오브)', effect: 'hpPct:-0.12;orb:corrupt' },
        { label: '제단의 성물을 챙긴다 (체력 8% 상실, 유물)', effect: 'hpPct:-0.08;relic' },
        { label: '진화의 오브를 챙긴다 (체력 4% 상실)', effect: 'hpPct:-0.04;orb:evolution' },
        { label: '떠난다', effect: 'none' }
      ]
    },
    {
      id: 'forge', title: '버려진 대장간', text: '식은 화로. 아직 쓸 만한 망치와 오브가 남아 있다.',
      choices: [
        { label: '각성의 오브를 챙긴다', effect: 'orb:awaken' },
        { label: '오브를 챙긴다 (증폭)', effect: 'orb:amplify' },
        { label: '무기를 벼린다 (진화의 오브 1개)', effect: 'orb:evolution' },
        { label: '골드를 뒤진다 (+35)', effect: 'gold:35' }
      ]
    },
    {
      id: 'merchant', title: '수상한 상인', text: '얼굴을 가린 상인이 변질의 오브를 내민다. "값은... 골드뿐일까?"',
      choices: [
        { label: '45 골드로 산다', effect: 'gold:-45;orb:transmute', req: 'gold:45' },
        { label: '카드를 넘긴다 (덱에서 1장 제거, 분열의 오브)', effect: 'orb:split;removeRandom' },
        { label: '연마의 오브를 50골드에 산다', effect: 'gold:-50;orb:refine', req: 'gold:50' },
        { label: '거절한다', effect: 'none' }
      ]
    },
    {
      id: 'mirror', title: '심연의 거울', text: '거울 속 내가 웃는다. 손을 뻗으면 무언가를 지울 수 있을 것 같다.',
      choices: [
        { label: '카드 1장을 지운다 (체력 8 상실)', effect: 'hp:8;removeRandom' },
        { label: '최대 체력 +10', effect: 'maxHp:10' },
        { label: '거울을 깬다 (각성의 오브, 체력 5 상실)', effect: 'hp:5;orb:awaken' },
        { label: '거울 속 성물을 꺼낸다 (체력 10 상실, 유물)', effect: 'hp:10;relic' }
      ]
    },
    {
      id: 'priest', title: '타락한 성직자', text: '"오브는 죄를 삼킨다. 삼킬수록 강해지지."',
      choices: [
        { label: '타락의 오브 2개를 받는다', effect: 'orb:corrupt;orb:corrupt' },
        { label: '치유받는다 (체력 25% 회복)', effect: 'hpPct:0.25' },
        { label: '축복받는다 (최대 체력 +6, 체력 회복)', effect: 'maxHp:6;hpPct:0.2' },
        { label: '성직자의 유물을 받는다 (체력 6% 상실)', effect: 'hpPct:-0.06;relic' }
      ]
    },
    {
      id: 'wanderer', title: '성물 행상', text: '등에 낡은 보따리를 진 노인이 성물 하나를 꺼내 든다. "싸게 넘기지."',
      choices: [
        { label: '30 골드로 성물을 산다 (유물)', effect: 'gold:-30;relic', req: 'gold:30' },
        { label: '60 골드로 성물을 산다 (유물)', effect: 'gold:-60;relic', req: 'gold:60' },
        { label: '그냥 지나친다', effect: 'none' }
      ]
    }
  ];

  /* ───────────────────────── 칭호 · 업적 ───────────────────────── */
  const achievements = {
    firstCorrupt: { name: '첫 타락', desc: '타락의 오브로 카드를 개조했다' },
    jackpot: { name: '도박의 왕', desc: '부작용 없이 타락 대박을 터뜨렸다', title: '오브 도박꾼' },
    firstAwaken: { name: '각성', desc: '오브 개조로 카드를 QTE 각성시켰다', title: '각성자' },
    boss1: { name: '성벽의 정복자', desc: '1구역 보스를 격파했다' },
    boss4: { name: '계단의 등반자', desc: '4구역 보스를 격파했다' },
    boss7: { name: '심연의 문턱', desc: '7구역 보스를 격파했다' },
    trueEnd: { name: '진엔딩 — 공허의 심장', desc: '8구역 최종 보스를 격파했다', title: '공허를 멎게 한 자' },
    firstClear: { name: '첫 클리어', desc: '8구역을 모두 돌파했다' },
    abyss5: { name: '심연 잠수', desc: '무한 심연 5층 도달', title: '잠수자' },
    abyss10: { name: '심연의 지배자', desc: '무한 심연 10층 도달', title: '심연 지배자' },
    masterCraft: { name: '장인', desc: '한 카드에 서로 다른 오브 4종 이상을 발랐다', title: '오브 크래프터' },
    noDamageBoss: { name: '무결', desc: '체력을 잃지 않고 보스를 잡았다' },
    smith: { name: '대장장이', desc: '대장간에서 파편 100개를 모았다', title: '파편 수집가' }
  };

  /* ───────────────────────── SVG 시길 ───────────────────────── */
  const SIG = {
    sword: '<path d="M12 2.4v12.2M8.4 14.6h7.2M12 14.6v7M10.6 2.4h2.8"/>',
    shield: '<path d="M12 2.8l8 2.6V12c0 4.8-3.6 7.8-8 9.2C7.6 19.8 4 16.8 4 12V5.4z"/><path d="M12 7.2v7.6M8.8 10.6h6.4"/>',
    star: '<path d="M12 2.2l2 6.6 6.8 2.9-6.8 2.9-2 6.9-2-6.9L3.2 11.7l6.8-2.9z"/>',
    crosshair: '<circle cx="12" cy="12" r="7"/><path d="M12 2.2v3.4M12 18.4v3.4M2.2 12h3.4M18.4 12h3.4"/><circle cx="12" cy="12" r="1.5"/>',
    plus: '<path d="M12 4v16M4 12h16"/>',
    skull: '<path d="M12 3a7 7 0 0 0-7 7v2.6c0 1.5 1.1 2.7 2.5 3.1V19a2 2 0 0 0 2 2h5a2 2 0 0 0 2-2v-3.3c1.4-.4 2.5-1.6 2.5-3.1V10a7 7 0 0 0-7-7z"/><circle cx="9.4" cy="10.6" r="1.35"/><circle cx="14.6" cy="10.6" r="1.35"/><path d="M10.6 16.2h2.8"/>',
    claw: '<path d="M5.6 4.2c2.7 4 3 11 .6 15.6"/><path d="M12 2.6c2.7 4.4 3 12 .6 17"/><path d="M18.4 4.2c2.7 4 3 11 .6 15.6"/>',
    axe: '<path d="M6.6 21L14 6.6"/><path d="M13.2 3.8c3.2-.4 5.9 1.4 7 4.4-2.9 1.9-6.2 1.8-8.6-.2"/>',
    candle: '<path d="M9.4 10.4h5.2V20.6H9.4z"/><path d="M12 2.8c1.9 2.6 1.9 4.7 0 6.2-1.9-1.5-1.9-3.6 0-6.2z"/><path d="M9.4 14.4h5.2"/>',
    ghost: '<path d="M5.8 20.6V11a6.2 6.2 0 0 1 12.4 0v9.6l-3.1-2-3.1 2-3.1-2z"/><circle cx="9.5" cy="10.4" r="1"/><circle cx="14.5" cy="10.4" r="1"/>',
    eye: '<path d="M2.4 12S6.4 6 12 6s9.6 6 9.6 6-4 6-9.6 6S2.4 12 2.4 12z"/><circle cx="12" cy="12" r="2.6"/>',
    crystal: '<path d="M12 2.4l6 6.6-6 12.6-6-12.6z"/><path d="M6 9h12M12 2.4v19.2"/>',
    tentacle: '<path d="M12 21.4c-5.2 0-8.4-3.3-8.4-7.2 0-3.7 2.9-6.6 6.5-6.6 2.9 0 5 2 5 4.5 0 2.1-1.5 3.6-3.4 3.6-1.6 0-2.7-1.1-2.7-2.4 0-1 .7-1.9 1.7-1.9"/>',
    crossed: '<path d="M3.6 3.6l10 10M13.6 3.6l-10 10M8.6 18.6v-3.2M17.6 20.4v-5.2M4.4 20.4v-5.2"/>',
    paw: '<circle cx="7" cy="8.2" r="1.7"/><circle cx="12" cy="6.4" r="1.7"/><circle cx="17" cy="8.2" r="1.7"/><path d="M12 11.2c3 0 5.2 2 5.2 4.5 0 2.2-2.2 3.4-5.2 3.4s-5.2-1.2-5.2-3.4c0-2.5 2.2-4.5 5.2-4.5z"/>',
    scales: '<path d="M12 3v17.6M6.6 6.4h10.8"/><path d="M6.6 6.4L4 13.2h5.2z"/><path d="M17.4 6.4L14.8 13.2H20z"/><path d="M8.4 20.8h7.2"/>',
    spiral: '<path d="M12 21a9 9 0 1 1 9-9c0 3-2.1 5.2-5.2 5.2-2.6 0-4.2-2.1-4.2-4.2 0-1.6 1.1-2.8 2.6-2.8"/>',
    crown: '<path d="M3.4 18.6l1.3-10.2 4.6 4.2 2.7-6.4 2.7 6.4 4.6-4.2 1.3 10.2z"/><path d="M4.6 21h14.8"/>',
    chalice: '<path d="M7.4 3.4h9.2l-.9 6.7a3.7 3.7 0 0 1-7.4 0z"/><path d="M12 13.4v5.6M8.6 20.6h6.8"/>',
    constellation: '<path d="M12 2.4l2.3 7.3 7.3 2.3-7.3 2.3-2.3 7.3-2.3-7.3L4.4 12l7.3-2.3z"/><path d="M18.6 17.4l.8 2.4 2.4.8-2.4.8-.8 2.4-.8-2.4-2.4-.8 2.4-.8z" transform="translate(-2,-2) scale(.8)"/>',
    up: '<path d="M12 5l6.5 11.5h-13z"/>',
    down: '<path d="M12 19L5.5 7.5h13z"/>',
    bag: '<path d="M5 8h14l-1.2 12.4H6.2z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    flame: '<path d="M12 21c3.6 0 6-2.4 6-5.6 0-3.6-3-5.4-4-9.4-2.2 2-2.6 4.4-2.2 6.2C10.4 10.6 9 9 9 6.6 6.8 8.6 6 11 6 15.4 6 18.6 8.4 21 12 21z"/>',
    sparkle: '<path d="M10.4 2.6l1.5 4.7 4.7 1.5-4.7 1.5-1.5 4.7-1.5-4.7L4.2 8.8l4.7-1.5z"/><path d="M17.6 14.4l.9 2.7 2.7.9-2.7.9-.9 2.7-.9-2.7-2.7-.9 2.7-.9z"/>',
    orbEvo: '<path d="M12 2.4l8.4 9.6L12 21.6 3.6 12z"/><path d="M3.6 12h16.8"/>',
    orbAmp: '<path d="M12 2.6v18.8M4.2 6.6l15.6 10.8M19.8 6.6L4.2 17.4"/>',
    orbTrans: '<path d="M12 2.4l5.4 5.4L12 21.6 6.6 7.8z"/><path d="M6.6 7.8h10.8"/>',
    orbSplit: '<rect x="3" y="7" width="8" height="12.4" rx="1.6"/><rect x="13" y="4.6" width="8" height="12.4" rx="1.6"/>',
    awaken: '<path d="M12 2.6l2.4 6.2 6.6 1-4.8 4.5 1.2 6.5L12 17.6 6.6 20.8l1.2-6.5L3 9.8l6.6-1z"/><circle cx="12" cy="11.6" r="2.1"/>',
    shard: '<path d="M12 2.4l3.2 5.8-3.2 3.4-3.2-3.4z"/><path d="M12 12.2l3.2 4.2L12 21.6l-3.2-5.2z"/>',
    /* 유물 */
    hourglass: '<path d="M6.4 3h11.2M6.4 21h11.2M7.6 3c0 4.8 4.4 5.6 4.4 9s-4.4 4.2-4.4 9M16.4 3c0 4.8-4.4 5.6-4.4 9s4.4 4.2 4.4 9"/><path d="M9.8 18.4h4.4"/>',
    dice: '<rect x="3.6" y="3.6" width="16.8" height="16.8" rx="3.4"/><circle cx="8.2" cy="8.2" r="1.1"/><circle cx="15.8" cy="15.8" r="1.1"/><circle cx="12" cy="12" r="1.1"/><circle cx="15.8" cy="8.2" r="1.1"/>',
    thorns: '<path d="M12 3.2l2.6 4.4 4.6-2.1-2.1 4.6 4.4 2.6-4.4 2.6 2.1 4.6-4.6-2.1L12 21.8l-2.6-4.4-4.6 2.1 2.1-4.6L2.5 12.3l4.4-2.6-2.1-4.6 4.6 2.1z"/><circle cx="12" cy="12.3" r="1.8"/>',
    heart: '<path d="M12 20.6C7 16.6 3.4 13.6 3.4 9.5 3.4 6.9 5.5 4.9 8 4.9c1.6 0 3.1.8 4 2.1.9-1.3 2.4-2.1 4-2.1 2.5 0 4.6 2 4.6 4.6 0 4.1-3.6 7.1-8.6 11.1z"/><path d="M12 9.2c.8 1.4.8 2.6 0 4"/>',
    ring: '<circle cx="12" cy="14.4" r="5.8"/><path d="M9.2 7.2L12 3.8l2.8 3.4"/><path d="M9.6 7.2h4.8"/><path d="M12 4v3.2"/>',
    drum: '<ellipse cx="12" cy="7.6" rx="8" ry="3.4"/><path d="M4 7.6v8.2c0 1.9 3.6 3.4 8 3.4s8-1.5 8-3.4V7.6"/><path d="M4.4 10.2l15.2 5.2M19.6 10.2l-15.2 5.2"/>',
    seal: '<path d="M12 2.4l7 3v6c0 4.6-3 7.6-7 10.2-4-2.6-7-5.6-7-10.2v-6z"/><path d="M12 7.4l1.6 3.1 3.4.5-2.4 2.3.5 3.3-3.1-1.6-3.1 1.6.5-3.3-2.4-2.3 3.4-.5z"/>',
    idol: '<path d="M12 2.4l3.6 3.8-1.2 3.2h-4.8L8.4 6.2z"/><path d="M8.8 9.4h6.4l1.6 4.8-1.8 6.6H9L7.2 14.2z"/><path d="M12 12.2v4.6"/><path d="M9.6 20.8h4.8"/>',
    core: '<circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="3.4"/><path d="M12 1.8v3M12 19.2v3M1.8 12h3M19.2 12h3"/>',
    pierce: '<path d="M3.5 12h13.5M11 5.5l6.5 6.5-6.5 6.5"/><path d="M19.5 5.5v13"/>',
    turn: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 3.5V8h-4.5"/>',
    hammer: '<path d="M3.4 20.6l8.4-8.4"/><path d="M9.6 4.4l6 6-2.6 2.6-6-6z"/><path d="M13.4 8.2l4.8-4.8 2.4 2.4-4.8 4.8z"/>'
  };
  function sigSvg(key, cls) {
    const d = SIG[key] || SIG.sparkle;
    return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
  }

  /* ───────────────────────── 상태이상 ───────────────────────── */
  const STATUS = {
    bleed: { name: '출혈', cls: 'bleed', desc: '턴 끝에 중첩만큼 피해(방어 무시), 1 감소' },
    mark: { name: '표식', cls: 'mark', desc: '받는 공격 피해 +15%/중첩 · 기갑은 치타 +25%/중첩' },
    res: { name: '공명', cls: 'res', desc: '카드를 낼 때 1 소모 → 그 카드 효과 1회 추가 발동' },
    weak: { name: '약화', cls: 'weak', desc: '주는 피해 -25%' },
    str: { name: '힘', cls: 'str', desc: '공격 피해 +중첩' },
    curse: { name: '저주', cls: 'curse', desc: '받는 피해 +25% (턴마다 1 감소)' },
    thorns: { name: '가시', cls: 'thorns', desc: '공격으로 이 적을 칠 때마다 공격자가 피해를 입는다' },
    burn: { name: '화상', cls: 'burn', desc: '턴 끝에 중첩만큼 피해(방어 무시) → 중첩 절반으로 연소' },
    poison: { name: '중독', cls: 'poison', desc: '턴 끝에 중첩만큼 피해(방어 무시) → 1 감소, 회복 불가' },
    shell: { name: '껍질', cls: 'shell', desc: '피해를 40%만 받는다. 맞을 때마다 1씩 벗겨진다' }
  };
  STATUS.block = { name: '방어', cls: 'block', desc: '받는 피해를 막는다. 턴 시작 시 사라진다' };
  STATUS.pierce = { name: '방어 관통', cls: 'pierce', desc: '방어도를 무시하고 피해를 준다' };
  STATUS.heat = { name: '과열', cls: 'heat', desc: '80 이상이면 피해 +30%, 100을 넘기면 과부하' };
  STATUS.ammo = { name: '탄환', cls: 'ammo', desc: '공격 카드가 소모해 피해 +7' };
  STATUS.blood = { name: '혈기', cls: 'bloodres', desc: '혈검 카드가 소비·증폭한다 (최대 10)' };
  STATUS.chain = { name: '공명 체인', cls: 'chain', desc: '공격/기술을 번갈아 내 3에 닿으면 에너지 +1·드로우 1' };

  function statusName(k) { return (STATUS[k] || { name: k }).name; }

  /* ───────────────────────── 카드 텍스트 ───────────────────────── */
  function describe(card) {
    const d = cards[card.id];
    const m = card.m || {};
    const lines = [];
    const add = (s) => { if (s) lines.push(s); };
    const eff = (v) => Math.max(0, Math.round(v));
    const mods = (m.used || []).length;

    d.ops.forEach((o) => {
      if (o.op === 'dmg') {
        let v = eff(o.v + (m.d || 0) + (o.modScale ? mods * o.modScale : 0));
        let t = o.all ? '모든 적에게 피해 ' + v : '피해 ' + v;
        if (o.hits > 1) t += ' ×' + o.hits;
        if (o.resScale) t += ' · 공명 1당 +' + o.resScale;
        if (o.markedBonus) t += ' · 표식 대상 2배';
        if (o.bloodScale) t += ' · 혈기 1당 +' + o.bloodScale;
        if (o.ammoAll) t += ' · 보유 탄환 수만큼';
        if (o.chainScale) t += ' · 공명 체인 1당 +' + o.chainScale;
        if (o.pierce) t += ' · 방어 무시';
        add(t);
      } else if (o.op === 'blk') {
        const v = eff(o.v + (m.b || 0) + (o.modScale ? mods * o.modScale : 0));
        if (v > 0) add('방어 ' + v + (o.perExhaust ? ' · 이번 전투 소멸 카드 1장당 +' + o.perExhaust : ''));
      } else if (o.op === 'draw') add('카드 ' + o.v + '장 드로우');
      else if (o.op === 'eng') add('에너지 +' + o.v);
      else if (o.op === 'nextEng') add('다음 턴 에너지 +' + o.v);
      else if (o.op === 'hpx') add('체력 ' + o.v + ' 상실');
      else if (o.op === 'heal') add('체력 ' + o.v + ' 회복');
      else if (o.op === 'charge') add('다음 공격 피해 ' + o.v + '배');
      else if (o.op === 'heat') add((o.v > 0 ? '과열 +' : '과열 ') + o.v);
      else if (o.op === 'ammo') add('탄환 +' + o.v);
      else if (o.op === 'blood') add('혈기 +' + o.v);
      else if (o.op === 'spendBlood') add('혈기 ' + o.v + ' 소모');
      else if (o.op === 'st') add(STATUS[o.key].name + ' ' + (o.who === 'me' ? '+' : '') + o.v + (o.who === 'me' ? '' : ' 부여') + (o.all ? ' (전체)' : ''));
    });

    (m.ex || []).forEach((id) => {
      const e = ampExtras.find((x) => x.id === id);
      if (e) add('[증폭] ' + e.name);
    });
    if (m.aff) {
      const a = affixes.find((x) => x.id === m.aff);
      if (a) add('[변질] ' + a.name);
    }
    (m.cor || []).forEach((id) => {
      const b = boons.find((x) => x.id === id) || curses.find((x) => x.id === id);
      if (b) add('[타락] ' + b.name);
    });
    if (d.retain) add('보류');
    if (d.innate) add('선천');
    if (d.curse) add('방해 — 태우면 사라진다');
    if (d.exhaust && (m.cor || []).indexOf('exhaust') < 0) add('소멸');
    if (m.awake) add('⚡QTE 각성');
    return lines;
  }

  /* 모바일 손패용 2줄 요약 — 핵심 수치만 남긴다 (길게 누르면 상세 카드) */
  function describeCompact(card, maxLen) {
    const d = cards[card.id]; if (!d) return '';
    const m = card.m || {};
    const mods = (m.used || []).length;
    const eff = (v) => Math.max(0, Math.round(v));
    const bits = [];
    d.ops.forEach((o) => {
      if (o.op === 'dmg') {
        const v = eff(o.v + (m.d || 0) + (o.modScale ? mods * o.modScale : 0));
        bits.push((o.all ? '모두 ' : '') + '피해 ' + v + (o.hits > 1 ? '×' + o.hits : ''));
      } else if (o.op === 'blk') {
        const v = eff(o.v + (m.b || 0) + (o.modScale ? mods * o.modScale : 0));
        if (v > 0) bits.push('방어 ' + v);
      } else if (o.op === 'heal') bits.push('회복 ' + o.v);
      else if (o.op === 'hpx') bits.push('체력 −' + o.v);
      else if (o.op === 'draw') bits.push('드로우 ' + o.v);
      else if (o.op === 'eng') bits.push('에너지 +' + o.v);
      else if (o.op === 'nextEng') bits.push('다음 턴 에너지 +' + o.v);
      else if (o.op === 'st') bits.push(STATUS[o.key].name + (o.who === 'me' ? ' +' : ' +') + o.v);
      else if (o.op === 'charge') bits.push('다음 공격 ' + o.v + '배');
      else if (o.op === 'heat') bits.push('과열 ' + o.v);
      else if (o.op === 'ammo') bits.push('탄환 +' + o.v);
      else if (o.op === 'blood') bits.push('혈기 +' + o.v);
      else if (o.op === 'spendBlood') bits.push('혈기 −' + o.v);
    });
    const cap = maxLen || 26;
    let out = '';
    for (let i = 0; i < bits.length; i++) {
      const next = out ? out + ' · ' + bits[i] : bits[i];
      if (next.length > cap && out) return out + ' …';
      out = next;
    }
    if ((m.cor || []).length && out.length + 5 <= cap) out += ' · 타락';
    if (d.retain && out.length + 5 <= cap) out += ' · 보류';
    if (d.innate && out.length + 5 <= cap) out += ' · 선천';
    if (d.exhaust && out.length + 5 <= cap) out += ' · 소멸';
    if (m.awake && out.length + 4 <= cap) out += ' ⚡';
    return out;
  }

  /* ───────────────────────── 아트 매핑 ───────────────────────── */
  const ART_BASE = 'assets/art/';
  const CARD_ART = {
    strike: 'slash', heavy: 'cleave', flurry: 'slash', chainSlash: 'slash', sharpen: 'cleave',
    aimedStrike: 'slash', quickJab: 'slash', modStrike: 'cleave', crimsonEdge: 'bloodslash',
    thirstFang: 'bloodslash', carnage: 'bloodslash', bloodPactEdge: 'bloodslash', veinCut: 'bloodslash',
    massacre: 'bloodmoon', bloodMoon: 'bloodmoon', bloodNova: 'bloodmoon', feast: 'bloodmoon',
    hemorrhage: 'bloodslash', heartPierce: 'bloodslash', bleedSlash: 'bloodslash', bloodStrike: 'bloodslash',
    bBloodThirst: 'bloodslash',
    defend: 'guard', bulwark: 'guard', fortify: 'guard', bloodGuard: 'guard', cover: 'guard',
    brace: 'guard', redMist: 'guard', orbitGuard: 'guard', ironArmor: 'guard', trench: 'guard',
    lastStand: 'guard', condense: 'guard', astralVeil: 'guard',
    focus: 'draw', manaCycle: 'draw', timeWarp: 'draw', bloodScript: 'draw', recycle: 'draw',
    starChart: 'draw', purge: 'draw',
    drain: 'bloodritual', selfCut: 'bloodritual', berserk: 'bloodritual', sacrifice: 'bloodritual',
    bloodOffering: 'bloodritual', bloodRite: 'bloodritual',
    mend: 'heal', feast2: 'heal',
    fracture: 'mark', hound: 'mark', executeShot: 'mark', markShot: 'mark', suppress: 'mark', prismShot: 'mark',
    bloodThirst: 'bloodslash', twinFang: 'bloodslash',
    bloodBurst: 'bloodmoon',
    starStrike: 'starbolt', starlight: 'starbolt', starJudgment: 'starbolt', zenith: 'starbolt',
    galaxy: 'galaxy', starEye: 'galaxy', resonanceBurst: 'galaxy', chainNova: 'galaxy', weave: 'galaxy',
    meteor: 'meteor', starRain: 'meteor', novaPulse: 'meteor',
    cometCall: 'meteor', astralStep: 'starbolt', eclipse: 'galaxy',
    snipe: 'sniper', reload: 'sniper', pierceShot: 'sniper', rapidFire: 'sniper', preciseShot: 'sniper',
    pointShot: 'sniper', railShot: 'sniper', headshot: 'sniper', braceShot: 'sniper', scatter: 'sniper',
    magDump: 'sniper', suppress2: 'sniper',
    thermite: 'flame', overclock: 'flame', emberToss: 'flame', burnMark: 'flame',
    coolant: 'armor', flashbang: 'sparkle', hexBrand: 'curse', frostbite: 'crystal'
  };

  const HERO_ART = { blood: 'hero_blood', star: 'hero_star', iron: 'hero_iron' };
  const ARENA_ART = {
    wall: 'assets/art/arena_wall.webp', chapel: 'assets/art/arena_chapel.webp',
    frost: 'assets/art/arena_frost.webp', forge: 'assets/art/arena_forge.webp',
    venom: 'assets/art/arena_venom.webp', abyss: 'assets/art/arena_abyss.webp',
    gold: 'assets/art/arena_gold.webp', void: 'assets/art/arena_void.webp'
  };
  const ARENA_FALLBACK = {
    chapel: 'arena_wall', frost: 'arena_abyss', forge: 'arena_wall', venom: 'arena_abyss',
    gold: 'arena_wall', void: 'arena_abyss'
  };
  function arenaArt(themeId) { return ARENA_ART[themeId] || ARENA_ART.wall; }
  const ENEMY_ART = {
    ghoulDog: 'enemy_hound', marauder: 'enemy_brute', shadowPriest: 'enemy_priest', ashWraith: 'enemy_wraith',
    eliteHunter: 'enemy_hunter', starWraith: 'enemy_wraith', abyssFeeder: 'enemy_hound', crystalGolem: 'enemy_brute',
    twinEnd: 'enemy_twin', fallenKnight: 'enemy_judge', voidEye: 'enemy_priest', abyssHound: 'enemy_hound',
    eliteJudge: 'enemy_judge', abyssEcho: 'enemy_wraith',
    bloodAcolyte: 'enemy_priest', crimsonChoir: 'enemy_priest', bloodMatron: 'enemy_twin',
    frostRevenant: 'enemy_wraith', iceOracle: 'enemy_priest', frostColossus: 'enemy_brute',
    slagGolem: 'enemy_brute', emberSmith: 'enemy_hunter', forgeChampion: 'enemy_brute',
    plagueCrawler: 'enemy_hound', hexWeaver: 'enemy_priest', plagueSaint: 'enemy_judge',
    voidHusk: 'enemy_wraith', rimWarden: 'enemy_judge',
    goldSentinel: 'enemy_judge', zealotBlade: 'enemy_twin', goldInquisitor: 'enemy_judge'
  };

  function artForEnemy(e) {
    if (!e) return null;
    const k = e.key || e.id;
    if (e.isBoss && k && BOSS_ART[k]) return ART_BASE + (BOSS_ART[k]) + '.webp';
    if (k && ENEMY_ART[k]) return ART_BASE + ENEMY_ART[k] + '.webp';
    const byName = Object.keys(enemies).find((x) => enemies[x].name === e.name);
    if (byName && ENEMY_ART[byName]) return ART_BASE + ENEMY_ART[byName] + '.webp';
    return null;
  }
  function cardArt(cardId) { return ART_BASE + 'card_' + (CARD_ART[cardId] || 'orb') + '.webp'; }
  function heroArt(stanceId) { return ART_BASE + (HERO_ART[stanceId] || 'hero_blood') + '.webp'; }
  function heroSprite(stanceId) { return ART_BASE + (HERO_ART[stanceId] || 'hero_blood') + '_full.webp'; }
  function heroFace(stanceId) { return ART_BASE + (HERO_ART[stanceId] || 'hero_blood') + '_face.webp'; }
  function bossArt(bossId) { return BOSS_ART[bossId] ? ART_BASE + BOSS_ART[bossId] + '.webp' : null; }
  function heroPose(stanceId, pose) {
    const base = ART_BASE + (HERO_ART[stanceId] || 'hero_blood');
    return base + (pose && pose !== 'idle' ? '_' + pose : '_full') + '.webp';
  }
  /* 보스 아트가 없는 신규 보스는 기존 보스 아트로 폴백한다 */
  function bossArtKey(bossId) { return BOSS_ART[bossId] || BOSS_ART_FALLBACK[bossId] || 'boss_abyss'; }
  function bossPose(bossId, pose) {
    const base = ART_BASE + bossArtKey(bossId);
    return base + (pose && pose !== 'idle' ? '_' + pose : '_full') + '.webp';
  }
  function enemySprite(e) {
    const p = artForEnemy(e);
    return p ? p.replace(/\.webp$/, '_full.webp') : null;
  }
  /* 보스 전신 아트가 따로 없으면 일반 스프라이트로 */
  function bossSprite(e) {
    if (!e || !e.key) return null;
    const key = bossArtKey(e.key);
    return ART_BASE + key + '_full.webp';
  }

  /* ───────────────────────── 시드 · 구역 순서 ───────────────────────── */
  function hash32(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function isoWeekKey(d) {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    const year = t.getUTCFullYear();
    const w = Math.ceil(((t - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
    return year + 'W' + String(w).padStart(2, '0');
  }
  function weeklySeed(now) {
    const key = isoWeekKey(now || new Date());
    const seed = hash32('orbcrafter-weekly:' + key);
    return { key: key, seed: seed, code: 'OC' + key.slice(2) + '-' + seed.toString(36).toUpperCase().slice(-4) };
  }
  function seedCode(seed) {
    return 'OC-' + (seed >>> 0).toString(36).toUpperCase().padStart(7, '0');
  }
  function parseSeedCode(str) {
    const s = String(str || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    const body = s.indexOf('OC') === 0 ? s.slice(2) : s;
    if (!/^[0-9A-Z]{7}$/.test(body)) return null;
    const n = parseInt(body, 36);
    return isFinite(n) && n > 0 ? (n >>> 0) : null;
  }

  /* 시드 → 1~7구역 테마 순서 (결정적 셔플). 8구역은 항상 'void'. */
  function themeOrder(seed) {
    const s = (seed >>> 0) || 1;
    const a = THEME_DEPTH_ORDER.slice();
    let h = hash32('orbcrafter-zones:' + s);
    for (let i = a.length - 1; i > 0; i--) {
      h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x9E3779B9) >>> 0;
      const j = h % (i + 1);
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a.concat(['void']);
  }

  function zoneInfo(zone, order) {
    zone = Math.max(1, zone | 0);
    const ids = (order && order.length >= 8) ? order : THEME_DEPTH_ORDER.concat(['void']);
    const themeId = zone >= 8 ? 'void' : ids[(zone - 1) % 7];
    const th = ZONE_THEMES[themeId] || ZONE_THEMES.wall;
    return {
      zone: zone, theme: themeId, name: th.name, sub: th.sub, lore: th.lore, palette: th.palette,
      env: th.env, pool: th.pool.slice(), elite: th.elite, boss: th.boss, art: th.art,
      range: th.range, final: zone >= 8, endless: zone > 8
    };
  }

  /* 난이도는 테마가 아니라 '몇 번째 구역인가'로만 오른다 */
  const D6 = {
    size: 5,
    wallsMin: 5, wallsMax: 7,
    roomsMin: 18, roomsMax: 20,
    plan: {
      early: { altar: 2, event: 2, shop: 1, elite: 2 },
      mid: { altar: 2, event: 1, shop: 1, elite: 3 },
      late: { altar: 2, event: 1, shop: 1, elite: 3 },
      final: { altar: 2, event: 1, shop: 1, elite: 3 },
      endless: { altar: 2, event: 1, shop: 1, elite: 3 }
    },
    threatStep: 2, threatHp: 0.075, threatDmg: 0.075, threatMaxLv: 12,
    cap: 11, capPerZone: 3, capMax: 36,
    relicCost: { common: 3, uncommon: 3, rare: 4 },
    cardCostBase: { basic: 1, common: 1, uncommon: 2, rare: 3 },
    cardCostDiv: 12, cardCostMax: 22,
    /* 깊이별 난이도 계단 (1~8) */
    depthHp: [0.84, 1.0, 1.18, 1.38, 1.58, 1.76, 1.92, 2.06],
    depthDmg: [0.86, 0.94, 1.02, 1.1, 1.18, 1.26, 1.33, 1.4],
    depthGold: [1.0, 1.15, 1.3, 1.5, 1.7, 1.95, 2.2, 2.6],
    eHp: 1.16, eDmg: 0.94,
    eliteHp: 1.16, eliteDmg: 0.88,
    bossHp: 0.94, bossDmg: 0.92,
    firstBattleOrb: true,
    bossBonus: { gold: 45, orb: 'corrupt', extraRelic: true, awaken: true },
    qte: { perfect: 1.35, fail: 0.85, smartChance: 0.66 },
    /* 대장간 — 파편으로 사는 영구 강화 */
    forge: {
      gold: { name: '초기 골드', desc: '출격 시작 골드 +15', max: 5, cost: 35, per: 15 },
      cap: { name: '출격 코스트', desc: '출격 코스트 상한 +1', max: 4, cost: 40, per: 1 },
      hp: { name: '최대 체력', desc: '최대 체력 +6', max: 3, cost: 50, per: 6 },
      orb: { name: '시작 오브', desc: '출격 시 무작위 오브 1개 지급', max: 1, cost: 150, per: 1 },
      qte: { name: 'QTE 연마', desc: 'QTE PERFECT 보너스 +5%', max: 3, cost: 45, per: 0.05 }
    },
    bot: {
      bossHp: 0.62, bossRooms: 5, bossMaxThreatLv: 8,
      exitHp: 0.3, exitThreatLv: 10, moveCap: 40, eliteHp: 0.56
    }
  };

  const TILE_META = {
    start: { name: '출발', sig: 'flame', desc: '이번 출격의 시작점' },
    battle: { name: '전투', sig: 'sword', desc: '일반 적과 조우한다' },
    elite: { name: '정예', sig: 'skull', desc: '강적 — 유물 + 오브 확정' },
    shop: { name: '상점', sig: 'bag', desc: '카드 · 오브 · 유물 (재방문 가능)' },
    altar: { name: '제단', sig: 'orbEvo', desc: '오브의 제단 — 오브 1개를 고른다' },
    event: { name: '이벤트', sig: 'sparkle', desc: '알 수 없는 일' },
    exit: { name: '탈출구', sig: 'pierce', desc: '전리품을 챙겨 살아서 귀환한다' },
    boss: { name: '보스', sig: 'crown', desc: '구역의 주인 — 격파하면 다음 구역 해금 + 추가 보상' },
    wall: { name: '암벽', sig: 'shield', desc: '이동 불가' }
  };
  function loadoutCap(zone, bonus) {
    return Math.min(D6.capMax, D6.cap + (Math.max(1, zone | 0) - 1) * D6.capPerZone + (bonus || 0));
  }

  const BAL = { enemyHp: 1.0, enemyDmg: 1.0, eliteHp: 1.0, eliteDmg: 1.0, bossHp: 1.0, bossDmg: 1.0, orbRate: 1.0, goldRate: 1.0, playerHp: 1.0 };

  root.DB = {
    SIG, sigSvg, BAL, D6, D5: D6, TILE_META, zoneInfo, loadoutCap, themeOrder, THEME_DEPTH_ORDER,
    stances, cards, ampExtras, affixes, boons, curses, orbs, ORB_IDS, MOD_SLOTS, AWAKEN_AT,
    ZONE_THEMES, relics, RELIC_IDS, enemies, bosses: {}, actDefs,
    events, achievements, STATUS, statusName, describe, describeCompact, heroPose, bossPose, bossSprite,
    CARD_ART, HERO_ART, BOSS_ART, ENEMY_ART, ARENA_ART, arenaArt, cardArt, heroArt, heroSprite, heroFace, bossArt, artForEnemy, enemySprite,
    weeklySeed, seedCode, parseSeedCode, isoWeekKey
  };

  /* 보스 정의를 enemies 풀과 분리해 노출 (engine 은 bosses 를 직접 읽는다) */
  const bosses = {};
  ['warden', 'constellation', 'abyssLord', 'bloodSaint', 'forgeTyrant', 'plagueMother', 'goldenHerald', 'voidHeart'].forEach((k) => {
    if (enemies[k]) bosses[k] = enemies[k];
  });
  root.DB.bosses = bosses;
})(window);
