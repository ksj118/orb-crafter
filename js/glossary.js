/* 오브 크래프터 — v4.0 키워드 도감 (슬더스식 키워드 툴팁 · 카드 상세)
 * 게임에서 실제로 쓰이는 메커닉 용어를 한 곳에 모으고, 수치는 Engine 규칙과 맞춘다.
 * DOM 의존 없음 — UI가 이 사전을 읽어 툴팁 카드·상세 화면을 그린다. */
(function (root) {
  'use strict';

  const T = [];
  const G = {};

  function add(o) {
    o.kind = o.kind || '키워드';
    o.color = o.color || '#efd084';
    o.rule = o.rule || [];
    if (!o.short) o.short = o.rule[0] || '';
    T.push(o);
    G[o.id] = o;
  }

  /* ── 상태이상 ─────────────────────────────────────────── */
  add({
    id: 'bleed', name: '출혈', kind: '상태이상', color: '#ff7d95', aliases: ['출혈'],
    short: '턴 끝에 중첩만큼 피해(방어 무시) → 중첩 1 감소',
    rule: [
      '해당 유닛의 턴이 끝날 때 중첩만큼 피해를 준다. 방어도를 무시한다.',
      '피해를 준 뒤 중첩이 1 감소한다.',
      '혈검 태세: 출혈 피해의 60%를 체력으로 회복하고, 적의 출혈 중첩 1당 공격 피해 +1 (최대 +6). 출혈을 부여할 때 +1 중첩.'
    ]
  });
  add({
    id: 'mark', name: '표식', kind: '상태이상', color: '#ffd166', aliases: ['표식'],
    short: '받는 공격 피해 +15%/중첩 · 적 턴 끝에 1 감소',
    rule: [
      '표식 1중첩당 이 유닛이 받는 공격 피해 +15% (기갑 태세에게는 +20%).',
      '기갑 태세가 표식 대상를 공격하면 중첩당 치명타 확률 +28% (최대 90%).',
      '표식 대상에게 표식을 부여하는 기갑 태세 카드는 +1중첩 더 준다.',
      '적의 턴이 끝날 때 중첩 1 감소.'
    ]
  });
  add({
    id: 'res', name: '공명', kind: '태세 자원', color: '#b3a8ff', aliases: ['공명'],
    short: '1 소모 → 그 카드 효과 1회 추가 발동 (최대 3)',
    rule: [
      '성좌 태세 전용. 매 턴 시작 시 공명 +1 (최대 3).',
      '카드를 낼 때 공명 1을 소모하면 그 카드의 효과가 1회 더 발동한다.',
      '공명 폭발처럼 "공명×N" 피해를 쓰는 카드는 소모 없이 중첩만큼 피해를 더한다.'
    ]
  });
  add({
    id: 'weak', name: '약화', kind: '상태이상', color: '#b8c0dc', aliases: ['약화'],
    short: '주는 피해 -25% · 턴마다 1 감소',
    rule: ['이 유닛이 주는 공격 피해가 25% 감소한다.', '자기 턴이 끝날 때 중첩 1 감소.']
  });
  add({
    id: 'str', name: '힘', kind: '상태이상', color: '#ff9d5c', aliases: ['힘'],
    short: '공격 피해 +중첩 (전투 내내 유지)',
    rule: ['이 유닛의 공격 피해에 중첩만큼 더한다. (다중 타격은 각 타격마다)', '전투가 끝날 때까지 감소하지 않는다.']
  });
  add({
    id: 'curse', name: '저주', kind: '상태이상', color: '#d59bff', aliases: ['저주'],
    short: '받는 피해 +25% · 턴마다 1 감소',
    rule: ['이 유닛이 받는 공격 피해가 25% 증가한다.', '자기 턴이 끝날 때 중첩 1 감소.']
  });
  add({
    id: 'thorns', name: '가시', kind: '상태이상', color: '#ffb07a', aliases: ['가시'],
    short: '공격으로 칠 때마다 공격자가 중첩만큼 피해',
    rule: ['이 유닛을 공격으로 칠 때마다 공격자가 중첩만큼 피해를 입는다.', '가시 피해는 방어도로 막을 수 있다.', '전투가 끝날 때까지 유지.']
  });
  add({
    id: 'block', name: '방어', kind: '방어도', color: '#9fd8ff', aliases: ['방어 '],
    short: '받는 피해를 중첩까지 흡수 · 내 턴 시작 시 소멸',
    rule: ['받는 공격 피해를 방어도만큼 흡수한다.', '내 턴이 시작될 때 방어도가 0이 된다(적의 방어도는 적 턴 시작 시).', '"방어 무시" 피해는 방어도를 통과한다.']
  });
  add({
    id: 'pierce', name: '방어 관통', kind: '키워드', color: '#ff9d5c', aliases: ['방어 무시', '방어 관통', '관통'],
    short: '방어도를 무시하고 체력에 직접 피해',
    rule: ['이 피해는 대상의 방어도를 무시하고 체력에 그대로 들어간다.']
  });
  add({
    id: 'hpLoss', name: '체력 상실', kind: '대가', color: '#ff8095', aliases: ['체력 ', '상실'],
    short: '방어로 막을 수 없는 체력 감소',
    rule: ['방어도로 막을 수 없고 회복도 아니다. 현재 체력이 그대로 줄어든다.', '체력이 0이 되면 그 자리에서 죽는다.']
  });
  add({
    id: 'heal', name: '회복', kind: '키워드', color: '#a8ffd8', aliases: ['회복'],
    short: '최대 체력까지만 회복',
    rule: ['현재 체력을 그만큼 회복한다. 최대 체력을 넘지 않는다.']
  });
  add({
    id: 'crit', name: '치명타', kind: '키워드', color: '#ffe9a8', aliases: ['치명타'],
    short: '피해 2배',
    rule: ['치명타가 터지면 그 타격의 피해가 2배가 된다.', '기갑 태세는 표식 중첩당 치명타 확률 +28% (최대 90%).', '"확정 치명타" 옵션이 붙은 카드는 항상 치명타.']
  });
  add({
    id: 'exhaust', name: '소멸', kind: '키워드', color: '#c39bff', aliases: ['소멸'],
    short: '사용 후 이번 전투에서 제외',
    rule: ['사용하면 버릴 더미가 아니라 소멸 더미로 간다. 이번 전투에서는 다시 뽑히지 않는다.', '전투가 끝나면 덱으로 돌아온다.']
  });
  add({
    id: 'charge', name: '장전', kind: '키워드', color: '#ffb638', aliases: ['장전', '피해 '],
    short: '다음 공격 1회의 피해 ×중첩',
    rule: ['다음 공격 카드의 첫 타격 피해가 장전 수치만큼 배가 된다.', '한 번 쓰면 장전이 풀린다.']
  });
  add({
    id: 'energy', name: '에너지', kind: '자원', color: '#7fc4ff', aliases: ['에너지'],
    short: '카드 사용 비용 · 턴 시작 시 최대치로 회복',
    rule: ['카드를 내려면 코스트만큼 에너지를 쓴다.', '매 턴 시작 시 에너지가 최대치(기본 3)로 회복된다.', '"다음 턴 에너지"는 다음 턴 시작 시 최대치에 더해진다.']
  });
  add({
    id: 'draw', name: '드로우', kind: '키워드', color: '#b9a6ff', aliases: ['드로우'],
    short: '뽑을 더미에서 카드를 뽑는다',
    rule: ['뽑을 더미에서 카드를 그만큼 뽑아 손패에 넣는다.', '더미가 비면 버릴 더미를 섞어 새로 만든다.']
  });
  add({
    id: 'damage', name: '피해', kind: '키워드', color: '#ff8fa5', aliases: [],
    short: '공격 피해 — 방어도 → 체력 순서로 들어간다',
    rule: ['힘·표식·약화·치명타·태세 보정이 모두 반영된 값이다.', '방어도가 있으면 방어도부터 깎이고, 남은 만큼 체력이 줄어든다.']
  });

  add({
    id: 'burn', name: '화상', kind: '상태이상', color: '#ff8a3c', aliases: ['화상'],
    short: '턴 끝에 중첩만큼 피해(방어 무시) → 중첩이 절반으로 연소',
    rule: ['해당 유닛의 턴이 끝날 때 중첩만큼 피해를 준다. 방어도를 무시한다.', '피해 후 중첩이 절반(내림)으로 줄어든다 — 계속 태우려면 다시 발라야 한다.', '용광로 지대에서는 매 턴 종료 시 모든 유닛이 화상 2를 얻는다.']
  });
  add({
    id: 'poison', name: '중독', kind: '상태이상', color: '#8fe39a', aliases: ['중독'],
    short: '턴 끝에 중첩만큼 피해(방어 무시) → 1 감소',
    rule: ['턴이 끝날 때 중첩만큼 피해를 준다. 방어도를 무시한다.', '중첩이 1씩 줄어들고, 회복으로 지울 수 없다.', '독기 늪에서는 매 턴 시작 모든 적이 중독 2를 얻는다.']
  });
  add({
    id: 'shell', name: '껍질', kind: '키워드', color: '#c9a6ff', aliases: ['껍질'],
    short: '받는 피해 40%만 통과 · 피해 횟수마다 1씩 벗겨짐',
    rule: ['껍질이 남아 있는 동안 들어오는 피해가 40%로 줄어든다(껍질 파쇄 유물은 65%).', '피해를 받을 때마다 껍질이 1씩 줄어든다 — 다단히트 카드로 빨리 벗길 수 있다.', '심연 균열·공허의 심장 구역에서는 적이 껍질을 두르고 시작한다.']
  });
  add({
    id: 'heat', name: '과열', kind: '태세 자원', color: '#ff8a3c', aliases: ['과열'],
    short: '80 이상이면 피해 +30% · 100을 넘기면 다음 턴 과부하',
    rule: ['기갑 태세 전용. 공격 카드를 낼 때마다 12 + 소모 탄환×4 만큼 오른다.', '과열 80 이상이면 그 공격의 피해가 30% 증가한다.', '100을 넘기면 다음 턴 에너지가 1 줄고 과열이 40으로 떨어진다(과부하).', '냉각재로 -35, 과급으로 +25 조절한다.']
  });
  add({
    id: 'ammo', name: '탄환', kind: '태세 자원', color: '#ffd479', aliases: ['탄환'],
    short: '공격 카드가 1발 소모 → 그 타격 피해 +7',
    rule: ['기갑 태세 전용. 공격 카드를 낼 때 탄환 1발을 자동 소모해 피해 +7.', '탄환이 없으면 보너스 없이 과열만 더 오른다.', '장전·견착·섬광탄·헤드샷으로 보충한다. 최대 6발.']
  });
  add({
    id: 'blood', name: '혈기', kind: '태세 자원', color: '#ff5b7a', aliases: ['혈기', '갈증'],
    short: '피격·자해로 축적(최대 10) · 혈기 비례 피해 · 6 이상이면 방어무시',
    rule: ['혈검 태세 전용. 잃은 체력 4당 1씩 쌓인다 (자해·출혈 틱 포함).', '혈기 비례 피해 카드는 혈기×N 만큼 피해가 는다.', '혈기가 6 이상이면 혈맹의 칼날이 방어를 무시하고, 공격 피해 +12%.', '혈의 신성처럼 혈기를 소모하는 카드도 있다.']
  });
  add({
    id: 'chain', name: '공명 체인', kind: '태세 자원', color: '#b3a8ff', aliases: ['공명 체인', '체인'],
    short: '공격↔기술 교차로 3까지 축적 → 에너지 +1 · 드로우 1',
    rule: ['성좌 태세 전용. 직전 카드와 다른 타입(공격↔기술)을 내면 체인이 1 오르고, 같은 타입이면 1로 초기화된다.', '체인이 3에 닿으면 에너지 +1과 드로우 1을 받고 0으로 돌아간다.', '체인 비례 피해 카드는 체인×N 만큼 피해가 는다.']
  });
  add({
    id: 'retain', name: '보류', kind: '키워드', color: '#9fd8ff', aliases: ['보류'],
    short: '턴이 끝나도 손패에 남는다',
    rule: ['이 카드는 턴 종료 시 버려지지 않고 손패에 남는다.', '다음 턴에 이어 써서 타이밍을 맞출 수 있다.']
  });
  add({
    id: 'innate', name: '선천', kind: '키워드', color: '#ffe9a8', aliases: ['선천'],
    short: '전투 시작 손패에 확정으로 들어온다',
    rule: ['전투가 시작되면 뽑을 더미에서 이 카드를 끌어와 첫 손패에 넣는다.', '초반 세팅 카드에 주로 붙는다.']
  });
  add({
    id: 'awaken', name: 'QTE 각성', kind: '오브', color: '#ffd479', aliases: ['각성', 'QTE 각성'],
    short: '오브 2회 이상 → 사용 시 QTE 미니게임 + 보너스 배율',
    rule: ['카드에 오브를 2회 이상 바르면 자동으로 QTE 각성이 붙는다 (각성의 오브는 즉시).', '각성 카드는 코스트가 낮아도 QTE가 발동하고, QTE 등급이 1 오른다.', '각성·연마 1회당 PERFECT 보너스가 +10%씩 늘어난다(최대 +40%).']
  });
  add({
    id: 'refine', name: '연마의 오브', kind: '오브', color: '#7fc4ff', aliases: ['연마'],
    short: '개조 슬롯 +1 · QTE 보너스 +10% (최대 3회)',
    rule: ['카드의 개조 슬롯을 하나 더 쓰고 QTE 보너스를 10% 높인다.', '피해 카드면 피해 +1, 방어 카드면 방어 +1도 함께 붙는다.', '카드당 최대 3회.']
  });
  add({
    id: 'forge', name: '대장간', kind: '시스템', color: '#ffb07a', aliases: ['대장간', '분해', '파편'],
    short: '안 쓰는 카드·유물을 분해해 파편 → 영구 강화',
    rule: ['출격 편성의 대장간 탭에서 보관 카드·중복 유물을 분해해 파편을 얻는다.', '파편으로 초기 골드·출격 코스트·최대 체력·시작 오브·QTE 보너스를 영구히 올린다.', '강화는 모든 출격에 적용되고, 사망해도 사라지지 않는다.']
  });

  /* ── 태세 ─────────────────────────────────────────────── */
  add({
    id: 'bloodPact', name: '혈계약', kind: '태세 패시브', color: '#ff6b81', aliases: [],
    short: '출혈 흡혈 60% · 출혈 중첩당 피해 +1 · 체력 50% 이하 피해 +35%',
    rule: ['혈검 태세. 적의 출혈 피해 60%를 체력으로 회복한다.', '적의 출혈 중첩 1당 공격 피해 +1 (최대 +6).', '내 체력이 50% 이하이면 공격 피해 +35%.', '출혈을 부여할 때 +1중첩 더 준다.']
  });
  add({
    id: 'resonance', name: '성운', kind: '태세 패시브', color: '#b3a8ff', aliases: [],
    short: '턴 시작 공명 +1 · 공명 1 소모로 카드 효과 1회 추가',
    rule: ['성좌 태세. 매 턴 시작 시 공명 +1 (최대 3).', '카드를 낼 때 공명 1을 소모하면 그 카드 효과가 1회 더 발동한다.']
  });
  add({
    id: 'aimPassive', name: '조준', kind: '태세 패시브', color: '#ffd479', aliases: [],
    short: '표식 +1 부여 · 표식당 피해 +20% · 치명타 +28%',
    rule: ['기갑 태세. 표식을 부여할 때 +1중첩 더 준다.', '표식 중첩 1당 받는 공격 피해 +20%.', '표식 중첩 1당 치명타 확률 +28% (최대 90%), 치명타 피해 2배.']
  });

  /* ── 오브 (개조) ──────────────────────────────────────── */
  add({
    id: 'orbEvolution', name: '진화의 오브', kind: '오브', color: '#7fc4ff', aliases: ['진화'],
    short: '카드 수치 영구 강화 / 코스트 -1',
    rule: ['카드를 영구히 강화한다: 피해 +3 · 방어 +3 · 코스트 -1 중 하나.', '같은 카드에 여러 번 바를 수 있다.']
  });
  add({
    id: 'orbAmplify', name: '증폭의 오브', kind: '오브', color: '#4fe3c1', aliases: ['증폭'],
    short: '보조 효과를 덧붙인다 (카드당 2회까지)',
    rule: ['무작위 보조 효과를 하나 덧붙인다: 드로우 +1 · 출혈 +2 · 표식 +2 · 공명 +1 · 에너지 +1 · 방어 +4.', '카드당 최대 2회까지.']
  });
  add({
    id: 'orbTransmute', name: '변질의 오브', kind: '오브', color: '#c39bff', aliases: ['변질'],
    short: '카드 속성·발동 조건을 재굴림',
    rule: ['무작위 속성으로 바꾼다: 혈맹 · 성흔 · 조준 · 결전 · 경량 · 과부하 · 연쇄 · 수호 · 광기 · 메아리.', '이미 붙은 속성은 다시 나오지 않는다.']
  });
  add({
    id: 'orbSplit', name: '분열의 오브', kind: '오브', color: '#ffd479', aliases: ['분열'],
    short: '개조된 카드를 1장 복제',
    rule: ['개조된 카드만 복제할 수 있다. 덱에 같은 카드가 1장 더 생긴다.']
  });
  add({
    id: 'orbCorrupt', name: '타락의 오브', kind: '오브', color: '#ff5b7a', aliases: ['타락'],
    short: '사기 옵션 2개 vs 부작용 — 도박',
    rule: ['사기 옵션 2개를 얻는다.', '35% 확률로 부작용 없음(대박) · 45% 부작용 1개 · 20% 부작용 2개.']
  });

  add({
    id: 'orbAwaken', name: '각성의 오브', kind: '오브', color: '#ffd479', aliases: [],
    short: '카드를 즉시 QTE 각성시킨다',
    rule: ['카드를 즉시 QTE 각성시킨다 — QTE 등급 +1, PERFECT 보너스 +10%.', '각성한 카드는 사용할 때마다 미니게임이 열린다.', '카드당 1회만 쓸 수 있다.']
  });
  add({
    id: 'orbRefine', name: '연마의 오브', kind: '오브', color: '#7fc4ff', aliases: [],
    short: '슬롯 +1 · QTE 보너스 +10%',
    rule: ['개조 슬롯을 하나 더 쓰고 PERFECT 보너스를 10% 높인다.', '카드당 최대 3회.']
  });

  /* ── 카드 상태 표시 ───────────────────────────────────── */
  add({
    id: 'upgraded', name: '강화', kind: '카드', color: '#bff3e6', aliases: [],
    short: '오브 개조가 적용된 카드',
    rule: ['오브로 개조된 카드는 강화 표시가 붙는다.', '덱·보상·상점에서 카드를 눌러 개조 이력을 확인할 수 있다.']
  });

  /* ── 변질 속성 (DB.affixes) ───────────────────────────── */
  const AFF_STYLE = {
    bloodpact: { color: '#ff7d95' }, starmark: { color: '#b3a8ff' }, aim: { color: '#ffd166' },
    duel: { color: '#ff9d5c' }, light: { color: '#9fd8ff' }, overload: { color: '#ff6b81' },
    chain: { color: '#b9a6ff' }, aegis: { color: '#9fd8ff' }, madness: { color: '#ff5b7a' },
    echo: { color: '#c39bff' }
  };
  (function affixes() {
    const list = (root.DB && root.DB.affixes) || [];
    list.forEach((a) => {
      const st = AFF_STYLE[a.id] || { color: '#efd084' };
      add({
        id: 'aff:' + a.id, name: a.name, kind: '변질 속성', color: st.color, aliases: [],
        short: a.desc,
        rule: ['변질의 오브로 붙는 카드 속성.', a.desc + '.', '변질은 속성을 덮어쓴다 — 이미 붙은 속성은 사라진다.']
      });
    });
  })();

  /* ── 타락 대박 (DB.boons) ─────────────────────────────── */
  (function boons() {
    const list = (root.DB && root.DB.boons) || [];
    list.forEach((b) => add({
      id: 'boon:' + b.id, name: b.name, kind: '타락 · 대박', color: '#ffd479', aliases: [],
      short: b.desc,
      rule: ['타락의 오브로 붙는 사기 옵션.', b.desc + '.', '타락 카드에는 대박 옵션 2개가 반드시 붙는다.']
    }));
  })();

  /* ── 타락 부작용 (DB.curses) ──────────────────────────── */
  (function curses() {
    const list = (root.DB && root.DB.curses) || [];
    list.forEach((c) => add({
      id: 'cur:' + c.id, name: c.name, kind: '타락 · 부작용', color: '#ff8095', aliases: [],
      short: c.desc,
      rule: ['타락의 오브로 붙는 부작용.', c.desc + '.', '부작용은 대박 옵션과 함께 붙는다 — 35% 확률로만 면제.']
    }));
  })();

  /* ── 증폭 보조효과 (DB.ampExtras) — 필요 시 표시 ───────── */
  (function amps() {
    const list = (root.DB && root.DB.ampExtras) || [];
    list.forEach((e) => add({
      id: 'amp:' + e.id, name: e.name, kind: '증폭 효과', color: '#4fe3c1', aliases: [],
      short: e.name,
      rule: ['증폭의 오브로 붙는 보조 효과.', '카드를 낼 때마다 추가로 발동한다.']
    }));
  })();

  /* ── 유물 ─────────────────────────────────────────────── */
  (function relics() {
    const list = (root.DB && root.DB.relics) || {};
    Object.keys(list).forEach((id) => {
      const r = list[id];
      if (!r) return;
      add({
        id: 'relic:' + id, name: r.name, kind: '유물', color: 'hsl(' + r.hue + ' 90% 70%)', aliases: [],
        short: r.desc,
        rule: ['런 내내 유지되는 유물 효과.', r.desc + '.']
      });
    });
  })();

  /* ── 텍스트 스캔 ──────────────────────────────────────── */
  const SCAN = T.filter((t) => (t.aliases || []).length).map((t) => ({ id: t.id, aliases: t.aliases }));
  /* 긴 별칭부터 매칭 — '방어 무시'가 '방어 '보다 먼저 잡히게 */
  SCAN.sort((a, b) => Math.max.apply(null, b.aliases.map((x) => x.length)) - Math.max.apply(null, a.aliases.map((x) => x.length)));

  function scan(text) {
    if (!text) return [];
    const s = String(text);
    const hits = [];
    SCAN.forEach((t) => {
      let idx = -1;
      let best = -1;
      t.aliases.forEach((a) => {
        const i = s.indexOf(a);
        if (i >= 0 && (best < 0 || i < best)) best = i;
      });
      idx = best;
      if (idx >= 0) hits.push({ id: t.id, at: idx });
    });
    hits.sort((a, b) => a.at - b.at);
    const out = [];
    hits.forEach((h) => { if (out.indexOf(h.id) < 0) out.push(h.id); });
    return out;
  }

  /* ── 카드 → 키워드 ────────────────────────────────────── */
  function forCard(card) {
    if (!card || !root.DB) return [];
    const d = root.DB.cards[card.id];
    if (!d) return [];
    const m = card.m || {};
    const out = [];
    const push = (id) => { if (G[id] && out.indexOf(id) < 0) out.push(id); };

    (d.ops || []).forEach((o) => {
      if (o.op === 'dmg') { push('damage'); if (o.pierce) push('pierce'); if (o.markedBonus) push('mark'); if (o.resScale) push('res'); if (o.bloodScale) push('blood'); if (o.chainScale) push('chain'); }
      else if (o.op === 'st') push(o.key);
      else if (o.op === 'hpx') push('hpLoss');
      else if (o.op === 'charge') push('charge');
      else if (o.op === 'draw') push('draw');
      else if (o.op === 'eng' || o.op === 'nextEng') push('energy');
      else if (o.op === 'blk') push('block');
      else if (o.op === 'heal') push('heal');
      else if (o.op === 'heat') push('heat');
      else if (o.op === 'ammo') push('ammo');
      else if (o.op === 'blood' || o.op === 'spendBlood') push('blood');
    });
    if (d.retain) push('retain');
    if (d.innate) push('innate');
    if (m.awake) push('awaken');
    if (d.stance === 'blood') push('bloodPact');
    if (d.stance === 'star') push('resonance');
    if (d.stance === 'iron') push('aimPassive');
    if (d.exhaust) push('exhaust');
    (m.ex || []).forEach((id) => push('amp:' + id));
    if (m.aff) push('aff:' + m.aff);
    (m.cor || []).forEach((id) => push('cur:' + id) || push('boon:' + id));
    /* 타락 목록은 대박/부작용이 섞여 있다 */
    (m.cor || []).forEach((id) => { push('boon:' + id); push('cur:' + id); });
    scan(root.DB.describe(card).join(' ')).forEach(push);
    return out;
  }

  /* ── 판독 ─────────────────────────────────────────────── */
  function entry(id) { return G[id] || null; }
  function all() { return T.slice(); }
  function byKind(kind) { return T.filter((t) => t.kind === kind); }

  root.GLOSSARY = {
    entry: entry, all: all, byKind: byKind, scan: scan, forCard: forCard,
    /* 별칭 포함 검색 — 툴팁에서 "이 말이 무슨 뜻인지" 물을 때 */
    find: function (word) {
      if (!word) return null;
      if (G[word]) return G[word];
      const w = String(word);
      return T.find((t) => t.name === w || (t.aliases || []).some((a) => a.trim() === w.trim())) || null;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
