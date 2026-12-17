/* 오브 크래프터 — 게임 데이터 (카드 · 오브 · 적 · 보스 · 이벤트)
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
      desc: '출혈은 방어를 무시하고, 출혈 피해의 60%를 체력으로 되돌려받는다. 출혈 중첩 1당 공격 피해 +1. 체력 50% 이하일 때 피해 +35%.',
      passive: '혈계약',
      passiveText: '출혈 피해 60% 흡혈 · 출혈 중첩당 공격 피해 +1 · 체력 50% 이하 +35%',
      deck: ['strike', 'strike', 'strike', 'strike', 'defend', 'defend', 'defend', 'bloodStrike', 'selfCut', 'bleedSlash']
    },
    star: {
      id: 'star', name: '성좌 태세', job: '술사', sig: 'star',
      color: '#8b7bff', glow: '#b3a8ff',
      hp: 72, energy: 3,
      tagline: '별의 공명으로 주문을 두 번 발동한다',
      desc: '매 턴 시작 시 공명 +1 (최대 3). 공명 1을 소모해 낸 카드는 효과가 1회 더 발동된다.',
      passive: '성운',
      passiveText: '턴 시작 공명 +1 (최대 3) · 공명 1 소모 → 카드 효과 1회 추가',
      deck: ['strike', 'strike', 'strike', 'strike', 'defend', 'defend', 'defend', 'starStrike', 'starlight', 'galaxy']
    },
    iron: {
      id: 'iron', name: '기갑 태세', job: '저격수', sig: 'crosshair',
      color: '#ffb638', glow: '#ffd479',
      hp: 82, energy: 3,
      tagline: '표식을 새기고 심장을 꿰뚫는다',
      desc: '표식 부여 시 +1. 표식 1당 받는 공격 피해 +20%, 치명타 확률 +28% (치명타 피해 2배).',
      passive: '조준',
      passiveText: '표식 부여 +1 · 표식 1당 피해 +20% · 치명타 +28% (2배)',
      deck: ['strike', 'strike', 'strike', 'strike', 'defend', 'defend', 'defend', 'markShot', 'cover', 'snipe']
    }
  };

  /* ───────────────────────── 카드 ─────────────────────────
   * ops:
   *  dmg   {v, hits, all, pierce, resScale, markedBonus}
   *  blk   {v}
   *  draw  {v}            eng {v}          hpx {v}        heal {v}
   *  st    {who:'foe'|'me', key, v}        charge {v}     nextEng {v}
   */
  const cards = {
    /* ── 기본 ── */
    strike: { name: '일격', cost: 1, type: 'attack', rarity: 'basic', stance: 'any', sig: 'sword', ops: [{ op: 'dmg', v: 7 }] },
    defend: { name: '방어', cost: 1, type: 'skill', rarity: 'basic', stance: 'any', sig: 'shield', ops: [{ op: 'blk', v: 6 }] },

    /* ── 중립 ── */
    heavy: { name: '강타', cost: 2, type: 'attack', rarity: 'common', stance: 'any', sig: 'sword', ops: [{ op: 'dmg', v: 16 }] },
    flurry: { name: '연격', cost: 1, type: 'attack', rarity: 'common', stance: 'any', sig: 'sword', ops: [{ op: 'dmg', v: 5, hits: 2 }] },
    bulwark: { name: '철벽', cost: 2, type: 'skill', rarity: 'common', stance: 'any', sig: 'shield', ops: [{ op: 'blk', v: 15 }] },
    focus: { name: '집중', cost: 1, type: 'skill', rarity: 'common', stance: 'any', sig: 'star', ops: [{ op: 'draw', v: 3 }] },
    drain: { name: '흡혈', cost: 2, type: 'attack', rarity: 'uncommon', stance: 'any', sig: 'sword', ops: [{ op: 'dmg', v: 8 }, { op: 'heal', v: 4 }] },
    fracture: { name: '균열', cost: 1, type: 'attack', rarity: 'common', stance: 'any', sig: 'crosshair', ops: [{ op: 'dmg', v: 6 }, { op: 'st', who: 'foe', key: 'mark', v: 2 }] },
    mend: { name: '재생', cost: 1, type: 'skill', rarity: 'uncommon', stance: 'any', sig: 'plus', exhaust: true, ops: [{ op: 'heal', v: 8 }] },
    fortify: { name: '요새화', cost: 1, type: 'skill', rarity: 'uncommon', stance: 'any', sig: 'shield', ops: [{ op: 'blk', v: 8 }, { op: 'nextEng', v: 1 }] },
    twinFang: { name: '쌍아', cost: 2, type: 'attack', rarity: 'uncommon', stance: 'any', sig: 'sword', ops: [{ op: 'dmg', v: 7, hits: 2 }, { op: 'st', who: 'foe', key: 'bleed', v: 2 }] },

    /* ── 혈검 ── */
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

    /* ── 성좌 ── */
    starStrike: { name: '성운 타격', cost: 1, type: 'attack', rarity: 'basic', stance: 'star', sig: 'star', ops: [{ op: 'dmg', v: 7 }, { op: 'st', who: 'me', key: 'res', v: 1 }] },
    starlight: { name: '별빛', cost: 0, type: 'skill', rarity: 'basic', stance: 'star', sig: 'star', ops: [{ op: 'st', who: 'me', key: 'res', v: 2 }] },
    galaxy: { name: '은하수', cost: 1, type: 'skill', rarity: 'basic', stance: 'star', sig: 'star', ops: [{ op: 'draw', v: 2 }, { op: 'st', who: 'me', key: 'res', v: 1 }] },
    meteor: { name: '유성', cost: 2, type: 'attack', rarity: 'common', stance: 'star', sig: 'star', ops: [{ op: 'dmg', v: 16 }] },
    manaCycle: { name: '마나 순환', cost: 1, type: 'skill', rarity: 'uncommon', stance: 'star', sig: 'star', ops: [{ op: 'eng', v: 2 }, { op: 'draw', v: 1 }] },
    condense: { name: '응축', cost: 1, type: 'skill', rarity: 'common', stance: 'star', sig: 'shield', ops: [{ op: 'blk', v: 5 }, { op: 'st', who: 'me', key: 'res', v: 1 }] },
    starEye: { name: '성좌의 눈', cost: 2, type: 'attack', rarity: 'uncommon', stance: 'star', sig: 'star', ops: [{ op: 'dmg', v: 8 }, { op: 'draw', v: 2 }] },
    starRain: { name: '유성우', cost: 2, type: 'attack', rarity: 'uncommon', stance: 'star', sig: 'star', ops: [{ op: 'dmg', v: 5, hits: 2, all: true }] },
    timeWarp: { name: '시간 왜곡', cost: 1, type: 'skill', rarity: 'rare', stance: 'star', sig: 'star', exhaust: true, ops: [{ op: 'draw', v: 3 }, { op: 'eng', v: 1 }] },
    starJudgment: { name: '별의 심판', cost: 3, type: 'attack', rarity: 'rare', stance: 'star', sig: 'star', ops: [{ op: 'dmg', v: 18 }, { op: 'st', who: 'me', key: 'res', v: 2 }] },
    resonanceBurst: { name: '공명 폭발', cost: 1, type: 'attack', rarity: 'uncommon', stance: 'star', sig: 'star', ops: [{ op: 'dmg', v: 6, resScale: 5 }] },
    astralVeil: { name: '성운의 장막', cost: 2, type: 'skill', rarity: 'rare', stance: 'star', sig: 'shield', ops: [{ op: 'blk', v: 10 }, { op: 'draw', v: 1 }, { op: 'st', who: 'me', key: 'res', v: 1 }] },

    /* ── 기갑 ── */
    snipe: { name: '저격', cost: 2, type: 'attack', rarity: 'basic', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 18 }] },
    markShot: { name: '표식 사격', cost: 1, type: 'attack', rarity: 'basic', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 7 }, { op: 'st', who: 'foe', key: 'mark', v: 2 }] },
    cover: { name: '엄폐', cost: 1, type: 'skill', rarity: 'basic', stance: 'iron', sig: 'shield', ops: [{ op: 'blk', v: 10 }] },
    reload: { name: '장전', cost: 1, type: 'skill', rarity: 'common', stance: 'iron', sig: 'crosshair', ops: [{ op: 'charge', v: 2 }, { op: 'draw', v: 1 }] },
    pierceShot: { name: '관통 사격', cost: 2, type: 'attack', rarity: 'common', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 12, pierce: true }] },
    rapidFire: { name: '연사', cost: 1, type: 'attack', rarity: 'common', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 4, hits: 3 }] },
    ironArmor: { name: '철갑', cost: 2, type: 'skill', rarity: 'uncommon', stance: 'iron', sig: 'shield', ops: [{ op: 'blk', v: 12 }, { op: 'draw', v: 1 }] },
    preciseShot: { name: '정밀 사격', cost: 3, type: 'attack', rarity: 'rare', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 29 }] },
    hound: { name: '사냥개', cost: 1, type: 'skill', rarity: 'common', stance: 'iron', sig: 'crosshair', ops: [{ op: 'st', who: 'foe', key: 'mark', v: 3 }] },
    executeShot: { name: '처형 사격', cost: 2, type: 'attack', rarity: 'uncommon', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 13, markedBonus: true }] },
    trench: { name: '진지 구축', cost: 1, type: 'skill', rarity: 'common', stance: 'iron', sig: 'shield', ops: [{ op: 'blk', v: 8 }, { op: 'nextEng', v: 1 }] },
    pointShot: { name: '일점 사격', cost: 3, type: 'attack', rarity: 'rare', stance: 'iron', sig: 'crosshair', ops: [{ op: 'dmg', v: 11, hits: 2 }] }
  };

  /* ───────────────────── 증폭의 오브 부가효과 ───────────────────── */
  const ampExtras = [
    { id: 'draw1', name: '드로우 +1', ops: [{ op: 'draw', v: 1 }], tag: 'draw' },
    { id: 'bleed2', name: '출혈 +2', ops: [{ op: 'st', who: 'foe', key: 'bleed', v: 2 }], tag: 'bleed' },
    { id: 'mark2', name: '표식 +2', ops: [{ op: 'st', who: 'foe', key: 'mark', v: 2 }], tag: 'mark' },
    { id: 'res1', name: '공명 +1', ops: [{ op: 'st', who: 'me', key: 'res', v: 1 }], tag: 'res' },
    { id: 'eng1', name: '에너지 +1', ops: [{ op: 'eng', v: 1 }], tag: 'energy' },
    { id: 'blk4', name: '방어 +4', ops: [{ op: 'blk', v: 4 }], tag: 'block' }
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
    { id: 'echo', name: '메아리', desc: '코스트 -1, 방어 -3', ops: [{ op: 'blk', v: -3 }], cost: -1 }
  ];

  /* ───────────────────── 타락의 오브 — 대박 옵션 / 부작용 ───────────────────── */
  const boons = [
    { id: 'double', name: '2회 재발동', desc: '이 카드의 효과가 1회 더 발동 (공명과 중첩)', tier: 3 },
    { id: 'killEnergy', name: '처치 시 마나 +2', desc: '적을 처치하면 에너지 +2', tier: 2 },
    { id: 'dmgDouble', name: '피해 2배', desc: '이 카드의 피해 2배', tier: 3 },
    { id: 'costZero', name: '코스트 0', desc: '이 카드의 코스트 0', tier: 3 },
    { id: 'draw2', name: '전개', desc: '사용 시 카드 2장 드로우', tier: 2 },
    { id: 'critAlways', name: '확정 치명타', desc: '이 카드는 항상 치명타 (피해 2배)', tier: 3 },
    { id: 'pierce', name: '관통', desc: '방어를 무시한다', tier: 2 },
    { id: 'str2', name: '힘 +2', desc: '사용 시 힘 +2', tier: 2 }
  ];
  const curses = [
    { id: 'costUp', name: '코스트 +1', desc: '코스트 +1', tier: 1 },
    { id: 'exhaust', name: '소멸', desc: '사용 후 소멸', tier: 1 },
    { id: 'selfHp', name: '대가', desc: '사용 시 체력 3 상실', tier: 1 },
    { id: 'curseMark', name: '저주 변질', desc: '사용 시 무작위 적에게 표식 1 (내게도 약화 1)', tier: 1 },
    { id: 'discard', name: '산화', desc: '사용 시 무작위 카드 1장 버림', tier: 1 }
  ];

  /* ───────────────────────── 오브 정의 ───────────────────────── */
  const orbs = {
    evolution: { id: 'evolution', name: '진화의 오브', eng: 'Evolution Orb', sig: 'orbEvo', hue: 205, desc: '카드 수치를 영구 강화하거나 코스트를 낮춘다' },
    amplify: { id: 'amplify', name: '증폭의 오브', eng: 'Amplify Orb', sig: 'orbAmp', hue: 135, desc: '카드에 보조 효과를 덧붙인다' },
    transmute: { id: 'transmute', name: '변질의 오브', eng: 'Transmute Orb', sig: 'orbTrans', hue: 275, desc: '카드 속성·발동 조건을 재굴림한다' },
    split: { id: 'split', name: '분열의 오브', eng: 'Split Orb', sig: 'orbSplit', hue: 45, desc: '개조된 카드를 1장 복제한다' },
    corrupt: { id: 'corrupt', name: '타락의 오브', eng: 'Corrupt Orb', sig: 'skull', hue: 350, desc: '사기 옵션 2개 vs 부작용 — 도박' }
  };

  /* ───────────────────────── 적 ─────────────────────────
   * intent: { atk:{v,hits,pierce}, blk, stSelf:{key,v}|[{key,v}], stFoe:{key,v}|[{key,v}], text }
   *  pierce: true → 방어도 무시 / thorns: 공격으로 칠 때마다 공격자 피해 / curse: 받는 피해 +25%
   */
  const enemies = {
    /* 1층 — 부패한 성벽 (v2.0: 매운맛. 1층부터 기믹으로 계산을 강요한다) */
    ghoulDog: { name: '부패한 사냥개', sig: 'claw', hp: [26, 30], tier: 'normal',
      pattern: [{ atk: { v: 8 }, text: '물어뜯기' }, { atk: { v: 4, hits: 2 }, stFoe: { key: 'bleed', v: 2 }, text: '핏빛 발톱' }, { atk: { v: 10 }, text: '덮치기' }] },
    marauder: { name: '성벽 약탈자', sig: 'axe', hp: [34, 40], tier: 'normal',
      pattern: [{ atk: { v: 11 }, text: '도끼 강타' }, { blk: 9, stSelf: { key: 'thorns', v: 2 }, text: '가시 방패' }, { atk: { v: 13 }, text: '분쇄' }] },
    shadowPriest: { name: '그림자 사도', sig: 'candle', hp: [30, 34], tier: 'normal',
      pattern: [{ stFoe: { key: 'weak', v: 2 }, text: '불경한 기도' }, { atk: { v: 10 }, text: '저주 손길' }, { atk: { v: 7 }, stFoe: { key: 'curse', v: 1 }, text: '저주 세례' }] },
    ashWraith: { name: '잿빛 망령', sig: 'ghost', hp: [24, 28], tier: 'normal',
      pattern: [{ atk: { v: 7 }, stFoe: { key: 'bleed', v: 2 }, text: '잿빛 손톱' }, { atk: { v: 9, pierce: true }, text: '영혼 관통' }] },
    eliteHunter: { name: '머리 사냥꾼', sig: 'skull', hp: [78, 86], tier: 'elite',
      pattern: [{ atk: { v: 15 }, text: '참수' }, { blk: 10, stSelf: { key: 'thorns', v: 3 }, text: '가시 갑주' }, { atk: { v: 5, hits: 3 }, text: '연쇄 베기' }, { atk: { v: 17, pierce: true }, text: '방패 부수기' }] },

    /* 2층 — 성좌의 회랑 */
    starWraith: { name: '별빛 망령', sig: 'eye', hp: [42, 46], tier: 'normal',
      pattern: [{ atk: { v: 12 }, text: '별빛 낙하' }, { blk: 10, stFoe: { key: 'curse', v: 1 }, text: '성좌의 속삭임' }, { atk: { v: 9, hits: 2 }, text: '쌍성' }] },
    abyssFeeder: { name: '심연 포식자', sig: 'tentacle', hp: [46, 52], tier: 'normal',
      pattern: [{ stFoe: { key: 'bleed', v: 3 }, text: '핏빛 촉수' }, { atk: { v: 16, pierce: true }, text: '심연의 이빨' }, { atk: { v: 9 }, stFoe: { key: 'weak', v: 2 }, text: '공허의 숨결' }] },
    crystalGolem: { name: '수정 골렘', sig: 'crystal', hp: [56, 62], tier: 'normal',
      pattern: [{ blk: 14, stSelf: { key: 'thorns', v: 3 }, text: '수정 갑주' }, { atk: { v: 18 }, text: '암석 주먹' }, { atk: { v: 8, hits: 2 }, text: '파편 세례' }] },
    twinEnd: { name: '쌍둥이 종결자', sig: 'crossed', hp: [88, 96], tier: 'elite',
      pattern: [{ atk: { v: 5, hits: 4 }, text: '교차 베기' }, { blk: 8, stSelf: { key: 'str', v: 3 }, text: '쌍둥이 각성' }, { atk: { v: 19, pierce: true }, text: '쌍검 관통' }, { blk: 12, atk: { v: 10 }, text: '방패 돌격' }] },

    /* 3층 — 심연 */
    fallenKnight: { name: '타락 성기사', sig: 'shield', hp: [60, 66], tier: 'normal',
      pattern: [{ atk: { v: 17 }, text: '타락 검격' }, { blk: 12, stSelf: { key: 'thorns', v: 4 }, text: '저주받은 갑주' }, { atk: { v: 21, pierce: true }, text: '성기사 돌진' }, { stSelf: { key: 'str', v: 2 }, text: '타락의 맹세' }] },
    voidEye: { name: '공허의 눈', sig: 'eye', hp: [52, 58], tier: 'normal',
      pattern: [{ stFoe: [{ key: 'weak', v: 2 }, { key: 'curse', v: 2 }], text: '공허의 시선' }, { atk: { v: 13, hits: 2 }, text: '공허 광선' }, { atk: { v: 10 }, stFoe: { key: 'bleed', v: 3 }, text: '핏빛 눈물' }] },
    abyssHound: { name: '심연 사냥개', sig: 'paw', hp: [46, 52], tier: 'normal',
      pattern: [{ atk: { v: 8, hits: 2 }, text: '연속 물기' }, { atk: { v: 23, pierce: true }, text: '심연 도약' }, { blk: 10, text: '그림자 엄폐' }] },
    eliteJudge: { name: '무결의 집행자', sig: 'scales', hp: [100, 110], tier: 'elite',
      pattern: [{ atk: { v: 27, pierce: true }, text: '무결의 심판' }, { blk: 18, stSelf: { key: 'thorns', v: 4 }, text: '결계 전개' }, { atk: { v: 6, hits: 4 }, text: '연속 처형' }, { blk: 10, stSelf: { key: 'str', v: 4 }, text: '집행 선언' }] },

    /* 무한 심연 전용 */
    abyssEcho: { name: '심연의 메아리', sig: 'spiral', hp: [60, 70], tier: 'normal',
      pattern: [{ atk: { v: 12, hits: 2 }, text: '메아리 연타' }, { stFoe: [{ key: 'weak', v: 2 }, { key: 'curse', v: 1 }], text: '심연의 속삭임' }, { atk: { v: 25, pierce: true }, text: '심연의 외침' }] }
  };

  /* ───────────────────────── 보스 ─────────────────────────
   * 패턴 주기가 명확한 다크소울식. phase2 진입 시 pattern2 사용.
   */
  const bosses = {
    warden: {
      name: '성흔의 파수꾼', title: 'ACT 1 — 성벽의 끝', sig: 'chalice', hp: [150, 150], tier: 'boss',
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
    constellation: {
      name: '침묵의 성좌', title: 'ACT 2 — 성좌의 회랑', sig: 'constellation', hp: [210, 210], tier: 'boss',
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
    abyssLord: {
      name: '심연의 군주', title: 'ACT 3 — 심연의 바닥', sig: 'crown', hp: [290, 290], tier: 'boss',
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
    }
  };

  const actDefs = [
    { act: 1, name: '부패한 성벽', boss: 'warden', pool: ['ghoulDog', 'marauder', 'shadowPriest', 'ashWraith'], elite: 'eliteHunter' },
    { act: 2, name: '성좌의 회랑', boss: 'constellation', pool: ['starWraith', 'abyssFeeder', 'crystalGolem'], elite: 'twinEnd' },
    { act: 3, name: '심연의 바닥', boss: 'abyssLord', pool: ['fallenKnight', 'voidEye', 'abyssHound'], elite: 'eliteJudge' }
  ];

  /* ───────────────────────── 유물 (Relic) — v2.0 ─────────────────────────
   * 정예·보스·이벤트·상점에서 획득. 상단 HUD에 상시 표시되고, 발동하면 반짝인다.
   */
  const relics = {
    bloodChalice: { id: 'bloodChalice', name: '피의 성배', sig: 'chalice', hue: 345, tier: 'common',
      desc: '적을 처치할 때마다 체력 3 회복' },
    crackedHourglass: { id: 'crackedHourglass', name: '균열의 모래시계', sig: 'hourglass', hue: 42, tier: 'rare',
      desc: '매 3턴째 턴 시작 시 에너지 +1' },
    taintedDie: { id: 'taintedDie', name: '타락한 주사위', sig: 'dice', hue: 280, tier: 'rare',
      desc: '카드를 낼 때 12% 확률로 도박 성공 — 그 카드의 피해 +50%' },
    thornMail: { id: 'thornMail', name: '가시 갑옷', sig: 'thorns', hue: 12, tier: 'uncommon',
      desc: '적이 공격할 때마다 그 적에게 피해 4 (방어 무시)' },
    manaCore: { id: 'manaCore', name: '마력 핵', sig: 'core', hue: 205, tier: 'uncommon',
      desc: '전투 첫 턴 시작 시 에너지 +1' },
    emberHeart: { id: 'emberHeart', name: '불타는 심장', sig: 'heart', hue: 18, tier: 'uncommon',
      desc: '체력 50% 이하일 때 주는 피해 +15%' },
    sigilShard: { id: 'sigilShard', name: '성흔 파편', sig: 'shard', hue: 265, tier: 'common',
      desc: '적에게 상태이상을 부여할 때마다 방어 2 획득' },
    greedRing: { id: 'greedRing', name: '탐욕의 반지', sig: 'ring', hue: 48, tier: 'common',
      desc: '골드 획득 +30% · 상점 가격 15% 할인' },
    ancientSkull: { id: 'ancientSkull', name: '고대의 해골', sig: 'skull', hue: 95, tier: 'rare',
      desc: '적을 처치할 때마다 에너지 +1' },
    warDrum: { id: 'warDrum', name: '전쟁의 북', sig: 'drum', hue: 355, tier: 'uncommon',
      desc: '매 턴 첫 공격 카드의 피해 +4' },
    wardenSeal: { id: 'wardenSeal', name: '수호자의 인장', sig: 'seal', hue: 195, tier: 'uncommon',
      desc: '매 턴 시작 시 방어 4 획득' },
    regenIdol: { id: 'regenIdol', name: '재생의 성물', sig: 'idol', hue: 140, tier: 'common',
      desc: '전투 승리 시 최대 체력의 8% 회복' }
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
        { label: '오브를 챙긴다', effect: 'orb:amplify' },
        { label: '무기를 벼린다 (진화의 오브 1개)', effect: 'orb:evolution' },
        { label: '대장간의 유물을 챙긴다 (골드 25)', effect: 'gold:-25;relic', req: 'gold:25' },
        { label: '골드를 뒤진다 (+35)', effect: 'gold:35' }
      ]
    },
    {
      id: 'merchant', title: '수상한 상인', text: '얼굴을 가린 상인이 변질의 오브를 내민다. "값은... 골드뿐일까?"',
      choices: [
        { label: '45 골드로 산다', effect: 'gold:-45;orb:transmute', req: 'gold:45' },
        { label: '카드를 넘긴다 (덱에서 1장 제거, 분열의 오브)', effect: 'orb:split;removeRandom' },
        { label: '상인의 성물을 60골드에 산다 (유물)', effect: 'gold:-60;relic', req: 'gold:60' },
        { label: '거절한다', effect: 'none' }
      ]
    },
    {
      id: 'mirror', title: '심연의 거울', text: '거울 속 내가 웃는다. 손을 뻗으면 무언가를 지울 수 있을 것 같다.',
      choices: [
        { label: '카드 1장을 지운다 (체력 8 상실)', effect: 'hp:8;removeRandom' },
        { label: '최대 체력 +10', effect: 'maxHp:10' },
        { label: '거울을 깬다 (분열의 오브, 체력 5 상실)', effect: 'hp:5;orb:split' },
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
    boss1: { name: '성벽의 정복자', desc: '1층 보스를 격파했다' },
    boss2: { name: '회랑의 파괴자', desc: '2층 보스를 격파했다' },
    boss3: { name: '심연의 정점', desc: '3층 보스를 격파했다', title: '심연의 주인' },
    firstClear: { name: '첫 클리어', desc: '3층을 모두 돌파했다' },
    abyss5: { name: '심연 잠수', desc: '무한 심연 5층 도달', title: '잠수자' },
    abyss10: { name: '심연의 지배자', desc: '무한 심연 10층 도달', title: '심연 지배자' },
    masterCraft: { name: '장인', desc: '한 카드에 서로 다른 오브 4종 이상을 발랐다', title: '오브 크래프터' },
    noDamageBoss: { name: '무결', desc: '체력을 잃지 않고 보스를 잡았다' }
  };


  /* ───────────────────────── SVG 시길 (단색 아이콘) ───────────────────────── */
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
    /* 유물 아이콘 (v2.0) */
    hourglass: '<path d="M6.4 3h11.2M6.4 21h11.2M7.6 3c0 4.8 4.4 5.6 4.4 9s-4.4 4.2-4.4 9M16.4 3c0 4.8-4.4 5.6-4.4 9s4.4 4.2 4.4 9"/><path d="M9.8 18.4h4.4"/>',
    dice: '<rect x="3.6" y="3.6" width="16.8" height="16.8" rx="3.4"/><circle cx="8.2" cy="8.2" r="1.1"/><circle cx="15.8" cy="15.8" r="1.1"/><circle cx="12" cy="12" r="1.1"/><circle cx="15.8" cy="8.2" r="1.1"/>',
    thorns: '<path d="M12 3.2l2.6 4.4 4.6-2.1-2.1 4.6 4.4 2.6-4.4 2.6 2.1 4.6-4.6-2.1L12 21.8l-2.6-4.4-4.6 2.1 2.1-4.6L2.5 12.3l4.4-2.6-2.1-4.6 4.6 2.1z"/><circle cx="12" cy="12.3" r="1.8"/>',
    heart: '<path d="M12 20.6C7 16.6 3.4 13.6 3.4 9.5 3.4 6.9 5.5 4.9 8 4.9c1.6 0 3.1.8 4 2.1.9-1.3 2.4-2.1 4-2.1 2.5 0 4.6 2 4.6 4.6 0 4.1-3.6 7.1-8.6 11.1z"/><path d="M12 9.2c.8 1.4.8 2.6 0 4"/>',
    shard: '<path d="M12 2.4l3.2 5.8-3.2 3.4-3.2-3.4z"/><path d="M12 12.2l3.2 4.2L12 21.6l-3.2-5.2z"/>',
    ring: '<circle cx="12" cy="14.4" r="5.8"/><path d="M9.2 7.2L12 3.8l2.8 3.4"/><path d="M9.6 7.2h4.8"/><path d="M12 4v3.2"/>',
    drum: '<ellipse cx="12" cy="7.6" rx="8" ry="3.4"/><path d="M4 7.6v8.2c0 1.9 3.6 3.4 8 3.4s8-1.5 8-3.4V7.6"/><path d="M4.4 10.2l15.2 5.2M19.6 10.2l-15.2 5.2"/>',
    seal: '<path d="M12 2.4l7 3v6c0 4.6-3 7.6-7 10.2-4-2.6-7-5.6-7-10.2v-6z"/><path d="M12 7.4l1.6 3.1 3.4.5-2.4 2.3.5 3.3-3.1-1.6-3.1 1.6.5-3.3-2.4-2.3 3.4-.5z"/>',
    idol: '<path d="M12 2.4l3.6 3.8-1.2 3.2h-4.8L8.4 6.2z"/><path d="M8.8 9.4h6.4l1.6 4.8-1.8 6.6H9L7.2 14.2z"/><path d="M12 12.2v4.6"/><path d="M9.6 20.8h4.8"/>',
    core: '<circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="3.4"/><path d="M12 1.8v3M12 19.2v3M1.8 12h3M19.2 12h3"/>',
    pierce: '<path d="M3.5 12h13.5M11 5.5l6.5 6.5-6.5 6.5"/><path d="M19.5 5.5v13"/>',
    turn: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 3.5V8h-4.5"/>'
  };
  function sigSvg(key, cls) {
    const d = SIG[key] || SIG.sparkle;
    return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
  }

  /* ───────────────────────── 텍스트 헬퍼 ───────────────────────── */
  const STATUS = {
    bleed: { name: '출혈', cls: 'bleed', desc: '턴 끝에 중첩만큼 피해(방어 무시), 1 감소' },
    mark: { name: '표식', cls: 'mark', desc: '받는 공격 피해 +15%/중첩 · 기갑은 치명타 확률 +25%/중첩' },
    res: { name: '공명', cls: 'res', desc: '카드를 낼 때 1 소모 → 그 카드 효과 1회 추가 발동' },
    weak: { name: '약화', cls: 'weak', desc: '주는 피해 -25%' },
    str: { name: '힘', cls: 'str', desc: '공격 피해 +중첩' },
    curse: { name: '저주', cls: 'curse', desc: '받는 피해 +25% (턴마다 1 감소)' },
    thorns: { name: '가시', cls: 'thorns', desc: '공격으로 이 적을 칠 때마다 공격자가 피해를 입는다' }
  };
  STATUS.block = { name: '방어', cls: 'block', desc: '받는 피해를 막는다. 턴 시작 시 사라진다' };
  STATUS.pierce = { name: '방어 관통', cls: 'pierce', desc: '방어도를 무시하고 피해를 준다' };

  function statusName(k) { return (STATUS[k] || { name: k }).name; }

  function describe(card, geo) {
    const d = cards[card.id];
    const m = card.m || {};
    const lines = [];
    const add = (s) => { if (s) lines.push(s); };
    const eff = (v) => Math.max(0, Math.round(v));

    d.ops.forEach((o) => {
      if (o.op === 'dmg') {
        const v = eff(o.v + (m.d || 0));
        let t = o.all ? '모든 적에게 피해 ' + v : '피해 ' + v;
        if (o.hits > 1) t += ' ×' + o.hits;
        if (o.resScale) t += ' (+공명×' + o.resScale + ')';
        if (o.markedBonus) t += ' (표식 대상 2배)';
        if (o.pierce) t += ' · 방어 무시';
        add(t);
      } else if (o.op === 'blk') {
        const v = eff(o.v + (m.b || 0));
        if (v > 0) add('방어 ' + v);
      } else if (o.op === 'draw') add('카드 ' + o.v + '장 드로우');
      else if (o.op === 'eng') add('에너지 +' + o.v);
      else if (o.op === 'nextEng') add('다음 턴 에너지 +' + o.v);
      else if (o.op === 'hpx') add('체력 ' + o.v + ' 상실');
      else if (o.op === 'heal') add('체력 ' + o.v + ' 회복');
      else if (o.op === 'charge') add('다음 공격 피해 ' + o.v + '배');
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
    if (d.exhaust && (m.cor || []).indexOf('exhaust') < 0) add('소멸');
    return lines;
  }

  /* ───────────────────────── 아트 매핑 (assets/art/*.webp) ─────────────────────────
   * 47장 전 카드가 16종 카테고리 아트에 매핑된다. 파일이 없으면 UI가 자동으로
   * 기존 SVG 시길로 폴백한다(img onerror).
   */
  const ART_BASE = 'assets/art/';
  const CARD_ART = {
    strike: 'slash', heavy: 'cleave', flurry: 'slash', chainSlash: 'slash',
    defend: 'guard', bulwark: 'guard', fortify: 'guard', bloodGuard: 'guard', cover: 'guard',
    focus: 'draw', manaCycle: 'draw', timeWarp: 'draw', bloodScript: 'draw',
    drain: 'bloodritual', selfCut: 'bloodritual', berserk: 'bloodritual',
    mend: 'heal',
    fracture: 'mark', hound: 'mark', executeShot: 'mark', markShot: 'mark',
    twinFang: 'bloodslash', bloodStrike: 'bloodslash', bleedSlash: 'bloodslash',
    bloodThirst: 'bloodslash', heartPierce: 'bloodslash',
    bloodBurst: 'bloodmoon', massacre: 'bloodmoon', bloodMoon: 'bloodmoon',
    starStrike: 'starbolt', starlight: 'starbolt', starJudgment: 'starbolt',
    galaxy: 'galaxy', condense: 'galaxy', starEye: 'galaxy', resonanceBurst: 'galaxy', astralVeil: 'galaxy',
    meteor: 'meteor', starRain: 'meteor',
    snipe: 'sniper', reload: 'sniper', pierceShot: 'sniper', rapidFire: 'sniper', preciseShot: 'sniper', pointShot: 'sniper',
    ironArmor: 'armor', trench: 'armor'
  };

  const HERO_ART = { blood: 'hero_blood', star: 'hero_star', iron: 'hero_iron' };
  const BOSS_ART = { warden: 'boss_warden', constellation: 'boss_constellation', abyssLord: 'boss_abyss' };
  /* 전투 아레나 배경 (v2.0) — 일반/정예는 성벽 제단, 보스는 붉은 심연 */
  const ARENA_ART = { normal: 'assets/art/arena_wall.webp', elite: 'assets/art/arena_wall.webp', boss: 'assets/art/arena_abyss.webp' };
  function arenaArt(tier) { return ARENA_ART[tier] || ARENA_ART.normal; }
  const ENEMY_ART = {
    ghoulDog: 'enemy_hound', marauder: 'enemy_brute', shadowPriest: 'enemy_priest', ashWraith: 'enemy_wraith',
    eliteHunter: 'enemy_hunter', starWraith: 'enemy_wraith', abyssFeeder: 'enemy_hound', crystalGolem: 'enemy_brute',
    twinEnd: 'enemy_twin', fallenKnight: 'enemy_judge', voidEye: 'enemy_priest', abyssHound: 'enemy_hound',
    eliteJudge: 'enemy_judge', abyssEcho: 'enemy_wraith'
  };

  /* enemies/bosses 는 id 로만 정의되므로, 런타임 적 객체의 id/name 으로 아트를 찾는다 */
  function artForEnemy(e) {
    if (!e) return null;
    const k = e.key || e.id;
    if (e.isBoss && k && BOSS_ART[k]) return ART_BASE + BOSS_ART[k] + '.webp';
    if (k && ENEMY_ART[k]) return ART_BASE + ENEMY_ART[k] + '.webp';
    if (k && BOSS_ART[k]) return ART_BASE + BOSS_ART[k] + '.webp';
    const byName = Object.keys(enemies).find((x) => enemies[x].name === e.name);
    if (byName && ENEMY_ART[byName]) return ART_BASE + ENEMY_ART[byName] + '.webp';
    return null;
  }
  function cardArt(cardId) { return ART_BASE + 'card_' + (CARD_ART[cardId] || 'orb') + '.webp'; }
  function heroArt(stanceId) { return ART_BASE + (HERO_ART[stanceId] || 'hero_blood') + '.webp'; }
  /* 전투 아레나용 전신 스탠딩 스프라이트 — 배경이 알파로 뚫린 WebP */
  function heroSprite(stanceId) { return ART_BASE + (HERO_ART[stanceId] || 'hero_blood') + '_full.webp'; }
  function heroFace(stanceId) { return ART_BASE + (HERO_ART[stanceId] || 'hero_blood') + '_face.webp'; }
  function bossArt(bossId) { return BOSS_ART[bossId] ? ART_BASE + BOSS_ART[bossId] + '.webp' : null; }
  /* v5.0 다중 포즈 — 대기(_full) · 공격(_attack) · 피격(_hit) */
  function heroPose(stanceId, pose) {
    const base = ART_BASE + (HERO_ART[stanceId] || 'hero_blood');
    return base + (pose && pose !== 'idle' ? '_' + pose : '_full') + '.webp';
  }
  function bossPose(bossId, pose) {
    if (!BOSS_ART[bossId]) return null;
    const base = ART_BASE + BOSS_ART[bossId];
    return base + (pose && pose !== 'idle' ? '_' + pose : '_full') + '.webp';
  }
  /* 적/보스 전신 스프라이트 (알파 WebP) */
  function enemySprite(e) {
    const p = artForEnemy(e);
    return p ? p.replace(/\.webp$/, '_full.webp') : null;
  }

  /* ───────────────────────── 주간 시드 · 공유 코드 ───────────────────────── */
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
  /** 이번 주 모두가 같은 지도·보상으로 겨루는 시드 */
  function weeklySeed(now) {
    const key = isoWeekKey(now || new Date());
    const seed = hash32('orbcrafter-weekly:' + key);
    return { key: key, seed: seed, code: 'OC' + key.slice(2) + '-' + seed.toString(36).toUpperCase().slice(-4) };
  }
  /** 아무 런이나 공유할 수 있는 시드 코드 (OC-XXXXXXX, 36진수) */
  function seedCode(seed) {
    return 'OC-' + (seed >>> 0).toString(36).toUpperCase().padStart(7, '0');
  }
  function parseSeedCode(str) {
    const s = String(str || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    const body = s.indexOf('OC') === 0 ? s.slice(2) : s;
    /* seedCode() 가 만드는 형식(7자 36진수)만 받는다 — 아무 글자가 시드가 되지 않도록 */
    if (!/^[0-9A-Z]{7}$/.test(body)) return null;
    const n = parseInt(body, 36);
    return isFinite(n) && n > 0 ? (n >>> 0) : null;
  }

  /* 밸런스 튜닝 노브 (시뮬레이션으로 조정) */
  const BAL = {
    enemyHp: 1.0, enemyDmg: 1.0,
    eliteHp: 1.0, eliteDmg: 1.0,
    bossHp: 1.0, bossDmg: 1.0,
    orbRate: 1.0, goldRate: 1.0,
    playerHp: 1.0
  };

  /* ═════════════════════════ v5.0 — 5×5 던전 탈출 · 창고 · 하드코어 ═════════════════════════
   * 모든 노브는 런타임에 읽으므로 시뮬레이션 튜닝에서 그대로 조정할 수 있다. */
  const D5 = {
    size: 5,
    wallsMin: 5, wallsMax: 7,          // 암벽 5~7 → 통로 방 18~20
    roomsMin: 18, roomsMax: 20,
    // 구역별 방 구성 (출발 1 · 보스 1 · 탈출구 1 은 고정)
    plan: {
      z1: { altar: 2, event: 2, shop: 1, elite: 2 },
      z2: { altar: 2, event: 1, shop: 1, elite: 3 },
      z3: { altar: 2, event: 1, shop: 1, elite: 3 },
      ze: { altar: 2, event: 1, shop: 1, elite: 3 }
    },
    /* 위협도(횃불) — 한 칸 이동마다 +1, threatStep 마다 적 체력/공격 상승 */
    threatStep: 2,
    threatHp: 0.08,
    threatDmg: 0.08,
    threatMaxLv: 12,
    /* 출격 코스트 상한 (Loadout Cap) — 같은 카드 중복 편성 시 편당 +1 */
    cap: 11, capPerZone: 2, capMax: 24,
    relicCost: { common: 3, uncommon: 3, rare: 4 },
    cardCostBase: { basic: 1, common: 1, uncommon: 2, rare: 3 },
    cardCostDiv: 9, cardCostMax: 20,
    /* 적 스펙 (구역 1~3 공통 · 위협/구역 배율과 곱해진다) */
    eHp: 1.40, eDmg: 1.30,
    eliteHp: 1.40, eliteDmg: 1.25,
    bossHp: 1.30, bossDmg: 1.20,
    /* 첫 전투 오브 확정 보정 */
    firstBattleOrb: true,
    /* 보스 격파 추가 희귀 보상 */
    bossBonus: { gold: 40, orb: 'corrupt', extraRelic: true },
    /* 구역 4+ (무한 심연) 배율 — 구역 3 대비 초과분마다 */
    zoneHp: 1.22, zoneDmg: 1.14,
    /* 구역 2·3 완충 배율 (v4 후반 적 풀을 단일 출객로 상대하므로 보정 — 구역 1엔 미적용) */
    zoneMul: { 2: [0.66, 0.66], 3: [0.52, 0.52] },
    /* QTE — 고코스트/희귀/타락 카드 한정. perfect +35%, fail -15% */
    qte: { perfect: 1.35, fail: 0.85, smartChance: 0.62 },
    /* 봇 전략 노브 (시뮬레이션 전용) */
    bot: {
      bossHp: 0.68,        // 보스 도전 최소 체력 비율
      bossRooms: 5,        // 보스 도전 전 최소 클리어 방 수
      bossMaxThreatLv: 7,
      exitHp: 0.32,        // 이 아래면 탈출
      exitThreatLv: 9,     // 위협이 이 이상이면 탈출
      moveCap: 40,
      eliteHp: 0.6
    }
  };
  /* 던전 타일 메타 */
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
  function zoneInfo(zone) {
    zone = Math.max(1, zone | 0);
    if (zone <= 3) {
      const a = actDefs[zone - 1];
      return { zone: zone, name: a.name, pool: a.pool.slice(), elite: a.elite, boss: a.boss, endless: false };
    }
    const pool = [];
    actDefs.forEach((a) => a.pool.forEach((p) => { if (pool.indexOf(p) < 0) pool.push(p); }));
    pool.push('abyssEcho');
    const bosses = ['warden', 'constellation', 'abyssLord'];
    const elites = ['eliteHunter', 'twinEnd', 'eliteJudge'];
    const k = zone - 4;
    return { zone: zone, name: '무한 심연 ' + (zone - 3) + '층', pool: pool, elite: elites[k % 3], boss: bosses[k % 3], endless: true };
  }
  function loadoutCap(zone) {
    return Math.min(D5.capMax, D5.cap + (Math.max(1, zone | 0) - 1) * D5.capPerZone);
  }

  root.DB = {
    SIG, sigSvg, BAL, D5, TILE_META, zoneInfo, loadoutCap, stances, cards, ampExtras, affixes, boons, curses, orbs, relics, RELIC_IDS, enemies, bosses, actDefs,
    events, achievements, STATUS, statusName, describe, heroPose, bossPose,
    CARD_ART, HERO_ART, BOSS_ART, ENEMY_ART, ARENA_ART, arenaArt, cardArt, heroArt, heroSprite, heroFace, bossArt, artForEnemy, enemySprite,
    weeklySeed, seedCode, parseSeedCode, isoWeekKey
  };
})(window);
