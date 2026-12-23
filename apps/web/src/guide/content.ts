// The text of the organizer guide (/guide/organizer). It is long and only this page needs it, so it is
// loaded with the page instead of joining the dictionaries every page carries (i18n/index.tsx).
//
// Two marks are allowed in the text: **strong**, and {{key}} for the name of a button, section or
// setting. {{key}} shows that key's current wording from the dictionaries, so the guide keeps up
// with the screens it describes.
import type { DraftStageKind, Lang, RuleExampleId } from '@pb/core';
import type { ChapterId, GuideAnchor, PartId } from './anchors';

interface Topic {
  id: PartId;
  options: { name: string; good: string; bad: string }[];
  pick: string;
  why: string;
}

/** One stop on the day of the event. */
interface RunStep {
  id: PartId;
  /** When it happens. */
  when: string;
  points: string[];
  note?: string;
}

export interface OrganizerContent {
  pageTitle: string;
  title: string;
  lead: string;
  toc: string;
  goals: { to: GuideAnchor; title: string; body: string }[];
  chapters: Record<ChapterId, { title: string; lead: string }>;
  parts: Record<PartId, string>;

  flow: {
    toss: string;
    tossBody: string;
    stage: Record<DraftStageKind, string>;
    counts: (first: number, second: number) => string;
    auto: string;
    left: (before: number, after: number) => string;
    leftShort: (n: number) => string;
    legend: string;
    set: (n: number) => string;
  };

  duel: { lead: string; reads: string[]; settingsTitle: string; settings: string[]; customizeTitle: string; customize: string[]; open: string };

  builder: {
    lead: string;
    sets: string;
    bestOf: (n: number) => string;
    pool: string;
    poolUnit: string;
    bans: string;
    bansUnit: string;
    less: (what: string) => string;
    more: (what: string) => string;
    initial: (v: string) => string;
    reset: string;
    actions: string;
    actionsValue: (n: number) => string;
    time: string;
    timeValue: (min: number, sec: number) => string;
    timeNote: string;
    extra: string;
    extraValue: (n: number) => string;
    formula: (pool: number, bans: number, sets: number, extra: number) => string;
    ok: string;
    manyExtra: string;
    uneven: (first: number, second: number) => string;
    lastBy: (role: 'first' | 'second', set: number) => string;
    killers: (n: number) => string;
    removed: string;
    added: string;
    same: string;
    swap: string;
    swapHint: string;
    save: string;
    saveHint: string;
    saveBlocked: string;
    templateName: (sets: number, pool: number, bans: number) => string;
  };

  design: {
    presetLead: string;
    presetHead: { use: string; setup: string; actions: string; why: string };
    presets: { sets: number; pool: number; bans: number; use: string; why: string }[];
    presetSetup: (sets: number, pool: number, bans: number) => string;
    tryIt: string;
    good: string;
    bad: string;
    recommended: string;
    topics: Topic[];
  };

  recipes: {
    choose: { simple: string; custom: string };
    partsLead: string;
    partsList: { name: string; body: string }[];
    examples: Record<RuleExampleId, { want: string; how: string[]; watch?: string }>;
    open: string;
    openHint: string;
    limitsLead: string;
    limits: { rule: string; instead: string }[];
  };

  check: {
    previewList: string[];
    rehearsal: string;
    errorsLead: string;
    errors: { level: 'error' | 'warning' | 'none'; what: string; fix: string }[];
    saveHead: { unit: string; holds: string; use: string };
    units: { unit: string; holds: string; use: string }[];
    placesLead: string;
    places: { name: string; body: string }[];
    copyRule: string;
  };

  run: {
    steps: RunStep[];
    powersHead: { action: string };
    powers: { action: string; staffed: string; self: string }[];
  };

  sides: { summary: string; points: string[] };
  faq: { q: string; a: string; to?: GuideAnchor }[];
  more: string;
}

const ja: OrganizerContent = {
  pageTitle: '主催者ガイド',
  title: 'ルール作成・運営ガイド',
  lead: '大会規定をドラフトのルールに落とし込み、当日の進行から結果の共有まで行うための主催者向けガイドです。まずは作成例を触ってみてください。',
  toc: '目次',
  goals: [
    { to: 'example-team', title: '標準の形式を調整したい', body: 'BO数・キラー数・バン数を変えて、手順と時間を確かめる' },
    { to: 'recipes', title: '大会規定を再現したい', body: 'やりたいことから設定を逆引きする' },
    { to: 'run', title: '当日の進め方を知りたい', body: 'ルーム作成から次の対戦までを時系列で確認' },
    { to: 'faq', title: '困ったことを解決したい', body: 'よくあるトラブルから探す' },
  ],
  chapters: {
    example: { title: '作成例で覚える', lead: 'ホーム画面にある2つのテンプレートが出発点です。流れを見てから、数字を変えて自分の大会に合わせます。' },
    design: { title: 'ルール設計のコツ', lead: '選択肢ごとの長所と短所、迷ったときのおすすめです。' },
    recipes: { title: '独自ルールの再現（逆引き）', lead: 'やりたいことを探し、その例をエディターで開いて調整するのが近道です。' },
    check: { title: '検証・保存・共有', lead: '公開前にプレビューで確認し、使い回せる単位で保存します。' },
    run: { title: '大会当日の運営', lead: '準備から次の対戦まで、時系列で並べています。' },
    sides: { title: '先キラーとマップ', lead: '使わない大会なら設定不要です。' },
    faq: { title: '困ったときは', lead: '症状から探せます。' },
  },
  parts: {
    'example-1v1': '1v1：11体・BO3',
    'example-team': 'チーム戦：数字を変えてみる',
    'design-presets': 'おすすめ構成',
    'design-pool': 'キラープールの大きさ',
    'design-ban': '初期バンの数',
    'design-order': '交互かスネークか',
    'design-first': '先攻の決め方',
    'design-last': '最終セットのキラー',
    'design-timer': '所要時間とタイマー',
    'recipes-parts': 'カスタムの部品',
    'recipes-limits': '再現できないルール',
    'check-preview': 'プレビューで見るところ',
    'check-errors': 'エラーと警告の直し方',
    'check-save': '保存の単位と共有',
    'run-setup': 'ルームを用意する',
    'run-invite': '招待リンクを配る',
    'run-staff': 'スタッフの権限',
    'run-start': '準備完了と開始',
    'run-live': '進行中：停止・再開・キャプテン',
    'run-fix': '間違いを直す',
    'run-result': '結果を確認・確定・共有する',
    'run-next': '次の対戦へ',
  },

  flow: {
    toss: 'コイントス',
    tossBody: '勝った側が先攻。両者が結果を確認すると始まります。',
    stage: { bans: '初期バン', picks: 'ピック', extraBans: '追加バン', last: '最後の1体' },
    counts: (f, s) => `先攻${f}回・後攻${s}回`,
    auto: '自動で決定',
    left: (a, b) => `残り ${a} → ${b}`,
    leftShort: (n) => `残${n}`,
    legend: '図の色は、コイントスでチーム1（青）が先攻、チーム2（オレンジ）が後攻になった場合です。',
    set: (n) => `セット${n}`,
  },

  duel: {
    lead: '各3バン → 各1ピック → 追加で各1バン → 最後に残った1体。10回の選択で3セット分のキラーがすべて決まります。',
    reads: [
      'セット1は先攻のピック、セット2は後攻のピック、セット3は**誰も選ばずに残った1体**です。',
      '先攻は最初にピックでき、後攻は最後のバンを握ります。残り2体のどちらを残すかを決めるのは後攻です。',
      'バン・ピックされたキラーは、そのドラフトでは再び使えません。',
    ],
    settingsTitle: 'このテンプレートのルーム設定',
    settings: ['{{editor.room.selfService}}', '共通の参加者リンク1つ', 'プレイヤー名を表示', 'タイマーなし', 'マップ・先キラーの指定なし'],
    customizeTitle: '自分用に変えるには',
    customize: [
      '下のボタン（ホームの{{home.tpl.fork}}と同じ）でコピーを開く。元の1v1は変わりません。',
      '{{editor.sec.pool}}でキラーを入れ替え、{{editor.sec.sequence}}でバン数やセット数を変える。',
      '{{editor.sec.preview}}で流れを確認し、{{home.tpl.save}}を押す。',
      'ホームの{{home.savedTitle}}に並ぶので、対戦のたびに{{home.new.create}}を押すだけです。',
    ],
    open: '1v1をカスタマイズ',
  },

  builder: {
    lead: '「Team vs Team」（25体・各5バン・BO3）を初期値にしています。数字を変えると、エディターと同じルールエンジンで手順を計算し直します。',
    sets: 'BO数',
    bestOf: (n) => `BO${n}（${n}セット）`,
    pool: 'キラー数',
    poolUnit: '体',
    bans: '初期バン数（各チーム）',
    bansUnit: '回',
    less: (w) => `${w}を1減らす`,
    more: (w) => `${w}を1増やす`,
    initial: (v) => `初期値：${v}`,
    reset: '初期値に戻す',
    actions: '合計操作回数',
    actionsValue: (n) => `${n}回`,
    time: '推定時間',
    timeValue: (m, s) => (m ? `約${m}分${s ? `${s}秒` : ''}` : `約${s}秒`),
    timeNote: 'バンとピックを1手20秒として計算。コイントスの確認や待ち時間は含みません。1体になるまで絞るので、操作回数は常に「キラー数−1」です。',
    extra: '追加バン',
    extraValue: (n) => (n < 0 ? `${-n}体不足` : `合計${n}回`),
    formula: (pool, bans, sets, extra) => `キラー${pool}体 ＝ 初期バン${bans} ＋ ${sets}セット分 ＋ 追加バン${extra}`,
    ok: 'エラーはありません。このまま保存できます。',
    manyExtra: 'これは警告なので、このまま使えます。初期値の「Team vs Team」も、ピック後の長い駆け引きを含む形式です。短くしたい場合は**キラー数を減らします**。初期バンを増やしても、ピックの前後の配分が変わるだけで合計は同じです。',
    uneven: (f, s) => `バンの合計が先攻${f}回・後攻${s}回で不公平になっています。キラー数を1体増減すると揃います。`,
    lastBy: (r, set) => `最後にバンするのは${r === 'first' ? '先攻' : '後攻'}です。セット${set}のキラーは、そのチームのピック扱いになります。`,
    killers: (n) => `ドラフトで使うキラー（${n}体）`,
    removed: '初期の25体から外したキラー',
    added: '追加したキラー',
    same: '初期の「Team vs Team」と同じ25体です。',
    swap: 'キラーを1体ずつ選ぶ',
    swapHint: 'キラー数の数字を変えると、外すキラーと足すキラーは自動で決まります。結果は上の一覧に出るので、誰を使うかはここで選び直してください。',
    save: 'この設定でテンプレートを作る',
    saveHint: '新しいテンプレートの編集画面に引き継ぎます。保存するまで何も作られず、元の「Team vs Team」や編集中の別のテンプレートにも影響しません。',
    saveBlocked: 'エラーを解消すると、テンプレートの作成に進めます。',
    templateName: (s, p, b) => `チーム戦 BO${s}・${p}体・各${b}バン`,
  },

  design: {
    presetLead: '最終セットに「最後に残った1体」を使う構成です。キラー数は「初期バンの合計＋セット数＋追加バンの合計」で決まります。',
    presetHead: { use: '用途', setup: '構成', actions: '操作・目安', why: '理由' },
    presets: [
      { sets: 1, pool: 9, bans: 3, use: '予選を短く', why: '1セットだけなので、バンだけで1体まで絞ります。' },
      { sets: 3, pool: 11, bans: 3, use: '1v1・小規模大会', why: '初参加でも流れを覚えやすく、待ち時間も短めです。' },
      { sets: 3, pool: 15, bans: 5, use: 'チーム戦の標準', why: '各5バンで対策を出しつつ、追加バンを各1回に抑えます。' },
      { sets: 3, pool: 25, bans: 5, use: '戦略重視のチーム戦', why: 'キラーの幅が広く、ピック後も各6バンの駆け引きがあります。' },
      { sets: 5, pool: 19, bans: 5, use: '準決勝・決勝', why: '各2ピックで得意キラーを出し合い、追加バンは各2回です。' },
    ],
    presetSetup: (s, p, b) => `BO${s}・${p}体・各${b}バン`,
    tryIt: '作成例に反映',
    good: '長所',
    bad: '短所',
    recommended: 'おすすめ',
    topics: [
      {
        id: 'design-pool',
        options: [
          { name: '小さい（9〜15体）', good: '短時間で終わり、練習するキラーを絞れる', bad: '毎試合似た顔ぶれになりやすい' },
          { name: '大きい（20体以上）', good: '構成の幅が広く、得意キラーを出しやすい', bad: '追加バンが増えて長引く。1体へのバンの重みも薄れる' },
        ],
        pick: '**1v1は11体、チーム戦は15体**から始める',
        why: 'どちらも追加バンが各1回で済みます。上限なく増やすより、大会のたびに顔ぶれを替えるほうが、所要時間を保ったまま変化を付けられます。',
      },
      {
        id: 'design-ban',
        options: [
          { name: '少なめ（各1〜3回）', good: '初心者でも考えやすく、得意キラーが残りやすい', bad: '苦手なキラーをすべては防げない' },
          { name: '多め（各5回以上）', good: '相手への対策がしっかり反映される', bad: '必要なキラー数が増えて長くなり、得意キラーも残りにくい' },
        ],
        pick: '**1v1は各3回、チーム戦は各5回**',
        why: '最も警戒する数体を落としても、選ぶ余地が残る数です。同じプールなら、初期バンを増減しても合計の操作回数は変わりません。変わるのは、ピックの前と後のどちらで多くバンするかです。',
      },
      {
        id: 'design-order',
        options: [
          { name: '交互（先・後・先・後）', good: '観戦者にも分かりやすく、進行ミスが起きにくい', bad: '先に動く側が常に一歩先に選べる' },
          { name: 'スネーク（先・後・後・先）', good: '先に選べる有利を打ち消しやすい', bad: '2手連続の番があり、慣れないと混乱する' },
        ],
        pick: 'まずは**交互**。先手の有利が問題になったら**スネーク**',
        why: 'シンプルの順番はバンからピックへ途切れずに続きます。スネークで初期バンが各3回や各5回のときは**後攻が先にピック**するため、参加者への説明に含めてください。',
      },
      {
        id: 'design-first',
        options: [
          { name: 'コイントス', good: '公平で説明がいらない', bad: '順位や成績が反映されない' },
          { name: '固定・上位チームが選ぶ', good: '予選の成績に報いられる', bad: '試合ごとにどちらがチーム1かを確認する必要がある' },
          { name: '権利リクエスト', good: '先攻と後攻の価値を両チームに分けられる', bad: '手順が増え、事前説明が必要になる' },
        ],
        pick: '予選は**コイントス**、決勝トーナメントは**上位チームが選ぶ**',
        why: '予選は手間の少なさが大切です。決勝では予選の成績に意味が生まれ、「選ぶ」形にすれば、先攻と後攻のどちらが有利かを主催者が決めずに済みます。',
      },
      {
        id: 'design-last',
        options: [
          { name: '最後に残った1体', good: '両チームのバンで決まり、決着戦のキラーに納得感がある', bad: 'プールが大きいと追加バンが長い' },
          { name: 'どちらかがピック', good: '短く終わり、得意キラーで決着できる', bad: '最終セットを選んだ側が有利になる' },
        ],
        pick: '奇数のBOでは**最後に残った1体**',
        why: 'ピックが各チーム同数になり、決着戦だけ誰かの得意キラーになることを避けられます。先攻と後攻のバンの総数が揃うプールの大きさにしてください。',
      },
      {
        id: 'design-timer',
        options: [
          { name: 'タイマーなし', good: '相談や初参加に優しい', bad: '長考で後の試合がずれる' },
          { name: 'タイマーあり', good: '進行の目安が全員に見える', bad: '短すぎると、チームで相談できない' },
        ],
        pick: '1v1は**30秒**、チーム戦は**45〜60秒**',
        why: 'このタイマーは**0になっても警告だけ**で、スキップも自動選択もしません。時間切れの扱い（注意、スタッフによる代理操作など）を大会規定に書いておきます。枠を組むときは、推定時間に入室・準備の5〜10分を足すと安全です。',
      },
    ],
  },

  recipes: {
    choose: {
      simple: '**シンプル**：1回のコイントス → 同数のバン → ピック →（奇数セットなら）追加バンと最後の1体。順番は交互かスネーク。',
      custom: '**カスタム**：それ以外すべて。シンプルで近い形を作り、{{editor.seq.toCustom}}で写してから直すと早く作れます。',
    },
    partsLead: 'カスタムは「ブロック」を上から順に実行します。',
    partsList: [
      { name: '{{editor.block.phase}}', body: '先攻と後攻が決まった一区切り。先攻を決め直したい所や、タイマーを変えたい所で分けます。' },
      { name: '手順', body: '{{editor.step.ban}}・{{editor.step.pick}}・{{editor.step.randomBan}}・{{editor.step.lastKiller}}の4種類。{{editor.pattern.label}}に「先後後先」のように入力すると一度に並べられます。' },
      { name: '{{editor.phase.first}}', body: '固定、コイントス、チームが選ぶ、権利で決定、前のフェーズと同じ・逆から選びます。' },
      { name: '{{editor.block.rights}}', body: '2つの権利から両チームが非公開で希望を出し、同時に公開します。希望が重なったときの決め方も選べます。' },
      { name: '{{editor.repeat.label}}', body: 'フェーズの手順を何巡も行います。1巡ごとに先攻と後攻を入れ替えることもできます。' },
    ],
    examples: {
      twoSets: {
        want: '2セットだけ行い、最後の1体は使わない',
        how: ['{{editor.seq.simple}}で{{editor.simple.sets}}を**2**にする。', '各1ピックで終わり、残りのキラーは使いません。追加バンもありません。'],
      },
      snake: {
        want: 'バンを「先・後・後・先」の順にしたい',
        how: ['{{editor.seq.simple}}の{{editor.simple.order}}を{{editor.simple.snake}}にする。'],
        watch: 'ピックにも同じ順番が続きます。この例では後攻が先にピックします。',
      },
      midBans: {
        want: 'BO5で、ピックの合間にもう一度バンを挟みたい',
        how: ['{{editor.seq.custom}}の1フェーズに「バン4 → ピック2 → バン4 → ピック2 → 最後に残ったキラー」を並べる。', '後半を「後・先」の順にすると、先に選ぶ側が入れ替わります。'],
        watch: 'キラー数は手順で減る数と同じ13体にします。',
      },
      seed: {
        want: '予選上位のチームを必ず先攻にしたい',
        how: ['フェーズの{{editor.phase.first}}を{{editor.first.team}}にしてチーム1を選ぶ。', 'ルームを作るたびに、上位チームへチーム1の招待リンクを渡す。'],
        watch: '{{editor.room.joinPerTeam}}を使ってください。共通リンクでは、参加者がチームを選べてしまいます。',
      },
      winnerChooses: {
        want: 'コイントスの勝者に、先攻か後攻かを選ばせたい',
        how: ['{{editor.phase.first}}を{{editor.first.choice}}、{{editor.first.chooser}}を{{editor.first.chooserToss}}にする。', '上位チームに選ばせる場合は、{{editor.first.chooser}}をそのチームにする。'],
      },
      swapPhase: {
        want: 'バンで後攻だったチームに、先にピックさせたい',
        how: ['バンとピックを別のフェーズに分ける。', '2つ目の{{editor.phase.first}}を{{editor.first.oppositePhase}}にし、1つ目のフェーズを指定する。'],
      },
      rights: {
        want: '「バン順を決める権利」と「後からピックする権利」を分け合いたい',
        how: [
          '先頭に{{editor.block.rights}}を置き、権利1をバンのフェーズの{{editor.right.chooseFirst}}、権利2をピックのフェーズの{{editor.right.goSecond}}にする。',
          '両方のフェーズの{{editor.phase.first}}を{{editor.first.right}}にする。',
          '希望が重なったときの扱いを、コイントス・優先チーム・再提出から選ぶ。',
        ],
      },
      repeat: {
        want: '「各1バン」を3巡し、巡ごとに先攻を入れ替えたい',
        how: ['フェーズには「先・後」のバンを1回ずつだけ置く。', '{{editor.repeat.label}}を**3**、順番を{{editor.repeat.swap}}にする。'],
        watch: '先攻を決めるコイントスは、最初の1回だけです。',
      },
      randomBans: {
        want: '最初にランダムで数体を外したい',
        how: ['フェーズの先頭に{{editor.step.randomBan}}を外したい数だけ置く。', '外れるキラーはドラフト中に自動で決まり、どちらのバンにも数えません。'],
      },
      neutralLast: {
        want: '最後の1体を、どちらのピックでもない扱いにしたい',
        how: ['{{editor.step.lastKiller}}の{{editor.step.credit}}を{{editor.credit.none}}にする。', 'ドラフトで先キラーも決めるなら、そのセットだけコイントスかチームの選択にする。'],
        watch: '「ピックしたチーム」がいないため、先キラーに「ピックしたチーム」「その相手」は使えません。',
      },
    },
    open: 'この例をエディターで開く',
    openHint: '新しいテンプレートとして開きます。キラーは仮のものなので、キラープールで選び直してください。',
    limitsLead: '次のルールは現在の手順では作れません。運用で補ってください。',
    limits: [
      { rule: '前のセットの勝敗で次の手順が変わる（敗者がピックなど）', instead: '全手順を対戦前に終える仕組みです。セットごとに1セットのルームを作り、結果に応じてチーム1・チーム2の招待リンクを渡し分けます。' },
      { rule: 'キラーの同時・非公開バンやピック', instead: '非公開にできるのは権利リクエストだけです。公開の交互かスネークに置き換えます。' },
      { rule: 'マップのバンやピック', instead: 'キラーごとに固定マップを1つ付けられます。選ばせたい場合はルーム外で決めます。' },
      { rule: '同じキラーの再使用・チーム別のプール', instead: 'プールは共通で、1体は1回だけ使えます。別々のルームに分けます。' },
      { rule: '時間切れの自動スキップ', instead: 'スタッフ進行にし、規定に沿ってスタッフが代理操作します。' },
    ],
  },

  check: {
    previewList: [
      '{{editor.pv.sets}}が、設定したセット数と同じか。',
      '各手順の担当が、大会規定の順番どおりか。',
      '最後に残るキラーの数が意図どおりか。「最後に残ったキラー」で終わるなら0体です。それ以外の余りは**警告されません**。',
      '先攻と後攻のバンの合計が揃っているか。',
    ],
    rehearsal: '保存したら、本番前に一度ルームを作って通しで試してください。自分だけで試すときは、片方の招待リンクを別のブラウザかシークレットウィンドウで開きます。',
    errorsLead: 'エラーは{{editor.sec.issues}}に一覧で出て、{{editor.issues.show}}を押すと該当箇所へ移動します。エラーがあるとテンプレートの保存もルームの作成もできません。警告は確認だけで進めます。',
    errors: [
      { level: 'error', what: '「最後に残ったキラー」の時点で、残りが1体ではない', fix: '残りが多ければバンを足すかプールを減らします。少なければその逆です。手順ごとの「残り」を見て調整します。' },
      { level: 'error', what: '決まるセット数と、設定したセット数が違う', fix: '「ピックの数＋最後に残ったキラー」をセット数に合わせます。' },
      { level: 'error', what: '選べるキラーが残っていない', fix: 'キラーを足すか、手順を減らします。繰り返しの回数も確認してください。' },
      { level: 'error', what: '「権利で決定」の先攻が決まらない', fix: '前の権利リクエストに、そのフェーズを対象にした権利をちょうど1つ用意します。' },
      { level: 'error', what: '参照するフェーズが後ろにある', fix: '「同じ」「逆」で指定できるのは、前のフェーズだけです。ブロックの順番を直します。' },
      { level: 'error', what: 'ピックしたチームがなく、先キラーを決められない', fix: 'そのセットの先キラーを、コイントスか特定のチームの選択にします。' },
      { level: 'warning', what: '追加バンが多い（シンプルで4回を超える）', fix: '時間が問題なければそのまま使えます。短くするなら、表示された数までプールを減らします。' },
      { level: 'warning', what: 'フェーズに手順がない', fix: '不要なら削除し、必要なら手順を追加します。' },
    ],
    saveHead: { unit: '単位', holds: '含まれるもの', use: '使いどころ' },
    units: [
      { unit: '{{saved.kind.pool}}', holds: 'キラーと、キラーごとのマップ', use: 'シーズンごとの使用キラーを、複数のルールで共用する' },
      { unit: '{{saved.kind.ruleset}}', holds: 'プール＋手順・セット・先キラー・タイマー', use: '同じルールを、設定の違うルームで使う' },
      { unit: '{{saved.kind.template}}', holds: 'ルールセット＋ルーム設定（種類・招待方法・名前の決め方など）', use: '**大会の対戦部屋を繰り返し作る。迷ったらこれ**' },
    ],
    placesLead: '保存先は3つです。',
    places: [
      { name: '{{saved.where.local}}', body: 'この端末だけに残ります。サイトデータを消すと失われます。' },
      { name: '{{saved.where.server}}', body: '共同主催者には{{saved.copyLink}}を渡します。相手はルームの作成や自分用の保存ができますが、元は変更できません。{{saved.manageLink}}は編集も削除もできるため、管理する人だけで保管します。最後に開くか変更してから、テンプレートは30日、それ以外は7日で消えます。' },
      { name: '{{editor.export}}', body: '期限のないバックアップです。{{editor.import}}で戻せます。' },
    ],
    copyRule: 'ルームは作成時のコピーを使います。後からテンプレートを直しても、**作成済みのルームは変わりません**。',
  },

  run: {
    steps: [
      {
        id: 'run-setup',
        when: '大会前',
        points: [
          '大会では{{editor.room.mode}}を{{editor.room.staffed}}にします。用意された2つのテンプレートは{{editor.room.selfService}}なので、{{home.tpl.fork}}で変更して保存してください。**ルームの種類は作成後に変えられません。**',
          '{{editor.sec.options}}で開始方法・招待方法・チームの人数・再接続猶予を決めます。大会では{{editor.room.startStaff}}と{{editor.room.joinPerTeam}}が安全です。',
          'テンプレートの{{home.new.create}}を対戦ごとに押します。',
        ],
        note: '開始しないルームは、作成から24時間で消えます。前日にまとめて作らず、当日に用意してください。',
      },
      {
        id: 'run-invite',
        when: '集合時',
        points: [
          '各チームには、そのチームの招待リンクだけを送ります。開いた人は表示名を入れて参加します。',
          '**スタッフリンクは運営だけ**で共有します。持っている人は全員、ルームのすべてを操作できます。',
          '参加できるのは両チーム合わせて16人と、スタッフ4人までです。観戦専用のリンクはありません。',
          'リンクを誤って送ったら、{{room.links.title}}で再発行します。古いリンクは使えなくなりますが、参加済みの人は残ります。不要な人は{{room.members.remove}}で外します。',
        ],
      },
      {
        id: 'run-staff',
        when: '役割分担',
        points: [
          '{{editor.room.staffed}}では、スタッフ全員が同じ権限を持ちます。操作する人を1人決めておくと、二重操作を防げます。',
          'スタッフの操作は履歴に残ります。',
          'キャプテンが確定前に選んでいるキラーや、公開前の権利リクエストは、スタッフにも見えません。',
        ],
      },
      {
        id: 'run-start',
        when: '開始',
        points: [
          '各チームの1人が{{room.claim}}を押し、続けて{{room.lobby.readyOff}}を押します。',
          '{{editor.room.startAuto}}なら両チームの準備完了で始まり、{{editor.room.startStaff}}なら運営が{{room.lobby.start}}を押します。',
          '準備完了を待たずに始めることもできます。警告が出て、履歴に残ります。',
          'ルールの変更は開始前だけです。{{room.lobby.editRules}}で保存すると両チームの準備完了が外れるので、押し直してもらいます。',
        ],
      },
      {
        id: 'run-live',
        when: '進行中',
        points: [
          '{{room.staff.pause}}でタイマーとキャプテンの操作を止め、{{room.staff.resume}}で続きから再開します。',
          '手番のキャプテンが切断すると、タイマーは自動で止まります。猶予（既定60秒）が過ぎると、チームメイトが引き継げます。',
          '待たずに交代させるには、{{room.staff.participants}}でメンバーを選び、{{room.members.makeCaptain}}を押します。',
          'コイントスの後は、両チームの確認を待っています。反応がなければスタッフが代わりに確認できます。',
        ],
      },
      {
        id: 'run-fix',
        when: 'ミスが起きたら',
        points: [
          '**直前の選択を戻す**：{{room.undo.staff}}。チームの操作を1つずつ戻します。コイントス、ランダムバン、公開済みの権利リクエストの結果は変わりません。',
          '**操作できない人の代わりに選ぶ**：{{room.staff.actFor}}でチームを選び、本人に確認したキラーを確定します。終わったら{{room.staff.actForNone}}に戻します。',
          '**最初からやり直す**：{{room.staff.restart}}。すべての選択を破棄し、コイントスも引き直します。確認のため「RESTART」と入力します。',
          '**対戦をやめる**：{{room.staff.abandon}}。結果は残らず、再開もできません。ルームは1時間後に閉じます。',
        ],
        note: '迷ったら、まず一時停止してから両チームに状況を説明します。',
      },
      {
        id: 'run-result',
        when: 'ドラフト終了後',
        points: [
          '確定する前に、各セットのキラー・マップ・先キラーを両チームと確認します。',
          '直すところがあれば{{room.staff.override}}で変更します。選べるのは**ドラフトで一度も使われていないキラー**だけです。最後の1体まで使う形式では残りがないため、取り消しで戻ります。',
          '{{room.finalize.button}}を押すと、**スタッフでも二度と変更できません**。',
          '{{result.image.button}}か{{room.finalize.copyLink}}で共有します。結果ページは30日間見られ、登録なしで開けます。',
        ],
      },
      {
        id: 'run-next',
        when: '次の試合',
        points: [
          'ルームは1ドラフトにつき1つです。同じテンプレートから新しく作り、新しいリンクを配ります。',
          '試合の勝敗、前の試合で使ったキラー、参加者は引き継がれません。勝敗と対戦表は別に管理してください。',
          '結果ページの{{result.newRoom}}は**ルールだけ**を引き継ぎます。ルーム設定ごと再利用するならテンプレートを使います。',
        ],
      },
    ],
    powersHead: { action: '操作' },
    powers: [
      { action: '開始', staffed: '自動、またはスタッフ（強制開始も可）', self: '両者の準備完了で自動' },
      { action: '一時停止・代理操作・やり直し', staffed: 'スタッフ', self: 'できない' },
      { action: '取り消し', staffed: 'スタッフ、または相手キャプテンの承認', self: '相手キャプテンの承認' },
      { action: 'キャプテンの交代', staffed: 'スタッフ、または本人からの譲渡', self: '本人からの譲渡' },
      { action: '参加者を外す', staffed: 'スタッフ', self: 'できない' },
      { action: '招待リンクの再発行', staffed: 'スタッフ（確定まで）', self: '作成者（開始前まで）' },
      { action: '中止', staffed: 'スタッフ', self: '一方の提案に相手が同意' },
      { action: '結果の修正', staffed: 'スタッフ（全手順の後、確定前）', self: 'できない（取り消しで戻す）' },
      { action: '結果の確定', staffed: 'スタッフ', self: '両キャプテン' },
    ],
  },

  sides: {
    summary: '設定方法を開く',
    points: [
      '**先キラー**は、セットの第1試合でキラー側を担当するチームです。{{editor.sec.sets}}で{{editor.sets.draftSides}}をオンにすると、ピックしたチーム・その相手・コイントス・チームの選択から、セットごとに決められます。',
      '迷ったら{{editor.side.picker}}で統一します。最後の1体は、既定では最後にバンしたチームのピック扱いです。',
      '**マップ**は{{editor.sec.pool}}の{{editor.maps.title}}で、キラーごとに1つ付けられます。そのキラーが使われるセットに自動で表示されます。',
      '用意された2つのテンプレートは、どちらも使わない設定です。',
    ],
  },

  faq: [
    { q: 'テンプレートを保存できない', a: '画面下の「エラーを修正」を押すと、最初のエラーへ移動します。警告だけなら保存できます。', to: 'check-errors' },
    { q: '25体にしたら「追加のバン」の警告が出る', a: 'エラーではなく、そのまま使えます。時間を短くしたいときだけ、キラー数を減らしてください。', to: 'example-team' },
    { q: 'テンプレートを直したのに、ルームのルールが変わらない', a: 'ルームは作成時のコピーを使います。開始前ならルームの{{room.lobby.editRules}}で直すか、テンプレートから作り直してください。', to: 'check-save' },
    { q: 'スタッフ用の操作が出てこない', a: 'セルフ進行のルームか、参加者用のリンクで入っています。スタッフリンクから入り直してください。セルフ進行は、後からスタッフ進行に変えられません。', to: 'run-staff' },
    { q: '準備完了が勝手に外れた', a: 'ルールやルーム設定を保存したか、キャプテンが交代したときに外れます。もう一度押してもらってください。', to: 'run-start' },
    { q: 'ドラフトが始まってから参加できない', a: '共通の参加者リンクでは、チームを選べるのは開始前だけです。途中参加がありうる大会では、チームごとの招待リンクを使ってください。', to: 'run-invite' },
    { q: 'タイマーが0になったのに進まない', a: '仕様です。警告だけで、手番は続きます。規定に沿って、待つか代理操作を行ってください。', to: 'design-timer' },
    { q: '間違ったキラーで確定された', a: '一時停止して両チームに確認し、直前の操作を取り消します。何手も前なら、1手ずつ戻します。', to: 'run-fix' },
    { q: 'キャプテンが戻ってこない', a: '参加者一覧から別のメンバーをキャプテンにします。1人だけのチームなら代理操作で進められます。', to: 'run-live' },
    { q: '確定した結果が間違っていた', a: '変更できません。新しいルームで作り直し、正しい結果のリンクを案内してください。', to: 'run-result' },
    { q: 'ルームが消えた', a: '未開始は作成から24時間、進行中は最後の操作から24時間、確定後は7日で閉じます。確定した結果のリンクは30日間使えます。' },
  ],
  more: '該当する章へ',
};

const en: OrganizerContent = {
  pageTitle: 'Organizer guide',
  title: 'Organizer guide',
  lead: 'Turn your event’s rulebook into a draft, then run it from the first invitation to the shared result. Start by playing with an example.',
  toc: 'Contents',
  goals: [
    { to: 'example-team', title: 'Adjust a standard format', body: 'Change sets, killers and bans, and see the steps and time' },
    { to: 'recipes', title: 'Rebuild my event’s rules', body: 'Find the settings for what you want to do' },
    { to: 'run', title: 'Run the event', body: 'From creating a room to the next match, in order' },
    { to: 'faq', title: 'Fix a problem', body: 'Look up common trouble' },
  ],
  chapters: {
    example: { title: 'Learn from examples', lead: 'The two templates on the home page are your starting point. See how they flow, then change the numbers to suit your event.' },
    design: { title: 'Designing good rules', lead: 'The upsides and downsides of each choice, and what to use when in doubt.' },
    recipes: { title: 'Rebuild house rules', lead: 'Find what you want to do, open that example in the editor and adjust it.' },
    check: { title: 'Check, save and share', lead: 'Check the preview before you publish, then save in a form you can reuse.' },
    run: { title: 'Running the event', lead: 'From preparation to the next match, in order.' },
    sides: { title: 'Starting sides and maps', lead: 'Skip this if your event does not use them.' },
    faq: { title: 'Troubleshooting', lead: 'Look up what you are seeing.' },
  },
  parts: {
    'example-1v1': '1v1: 11 killers, best of 3',
    'example-team': 'Team match: change the numbers',
    'design-presets': 'Recommended setups',
    'design-pool': 'Size of the killer pool',
    'design-ban': 'Number of initial bans',
    'design-order': 'Alternating or snake',
    'design-first': 'Who goes first',
    'design-last': 'Killer of the last set',
    'design-timer': 'Time and timer',
    'recipes-parts': 'Custom building blocks',
    'recipes-limits': 'Rules you cannot rebuild',
    'check-preview': 'What to look for in the preview',
    'check-errors': 'Fixing errors and warnings',
    'check-save': 'What to save and how to share',
    'run-setup': 'Prepare the rooms',
    'run-invite': 'Send the invitations',
    'run-staff': 'What staff can do',
    'run-start': 'Ready up and start',
    'run-live': 'During the draft: pause, resume, captains',
    'run-fix': 'Fix a mistake',
    'run-result': 'Check, finalize and share the result',
    'run-next': 'On to the next match',
  },

  flow: {
    toss: 'Coin toss',
    tossBody: 'The winner goes first. The draft begins once both sides confirm the result.',
    stage: { bans: 'Initial bans', picks: 'Picks', extraBans: 'Extra bans', last: 'Last killer left' },
    counts: (f, s) => `First ${f}, Second ${s}`,
    auto: 'Decided automatically',
    left: (a, b) => `${a} → ${b} left`,
    leftShort: (n) => `${n} left`,
    legend: 'The colors show Team 1 (blue) winning the toss and going first, with Team 2 (orange) second.',
    set: (n) => `Set ${n}`,
  },

  duel: {
    lead: '3 bans each, 1 pick each, 1 more ban each, then the last killer left. Ten choices settle the killers for all three sets.',
    reads: [
      'Set 1 is First’s pick, set 2 is Second’s pick, and set 3 is **the killer nobody chose**.',
      'First gets the first pick and Second gets the last ban, so Second decides which of the final two killers stays.',
      'A killer that was banned or picked cannot be used again in that draft.',
    ],
    settingsTitle: 'Room settings of this template',
    settings: ['{{editor.room.selfService}}', 'One shared participant link', 'Shows player names', 'No timer', 'No maps or starting sides'],
    customizeTitle: 'Make it your own',
    customize: [
      'Open a copy with the button below (the same as {{home.tpl.fork}} on the home page). The original 1v1 stays as it is.',
      'Swap killers in {{editor.sec.pool}}, and change the bans or sets in {{editor.sec.sequence}}.',
      'Check the flow in {{editor.sec.preview}}, then press {{home.tpl.save}}.',
      'It is now listed under {{home.savedTitle}} on the home page. Press {{home.new.create}} there for each match.',
    ],
    open: 'Customize the 1v1',
  },

  builder: {
    lead: 'This starts from “Team vs Team”: 25 killers, 5 bans each, best of 3. Change a number and the steps are worked out again by the same rules engine the editor uses.',
    sets: 'Best of',
    bestOf: (n) => `BO${n} (${n} ${n === 1 ? 'set' : 'sets'})`,
    pool: 'Killers',
    poolUnit: 'in the pool',
    bans: 'Initial bans per team',
    bansUnit: 'each',
    less: (w) => `${w}: one fewer`,
    more: (w) => `${w}: one more`,
    initial: (v) => `Starts at ${v}`,
    reset: 'Reset',
    actions: 'Total choices',
    actionsValue: (n) => String(n),
    time: 'Estimated time',
    timeValue: (m, s) => `About ${[m ? `${m} min` : '', s || !m ? `${s} s` : ''].filter(Boolean).join(' ')}`,
    timeNote: 'Counts 20 seconds for each ban and pick. Confirming the coin toss and waiting are not included. The pool is narrowed to one killer, so there is always one choice fewer than there are killers.',
    extra: 'Extra bans',
    extraValue: (n) => (n < 0 ? `${-n} ${n === -1 ? 'killer' : 'killers'} short` : `${n} in total`),
    formula: (pool, bans, sets, extra) => `${pool} killers = ${bans} initial bans + ${sets} for the sets + ${extra} extra bans`,
    ok: 'No errors. You can save this as it is.',
    manyExtra: 'This is only a warning, and you can use the setup as it is. “Team vs Team” itself includes a long exchange of bans after the picks. For a shorter draft, **use fewer killers**. More initial bans only move bans to before the picks: the total stays the same.',
    uneven: (f, s) => `First bans ${f} times and Second ${s} times, which is uneven. One killer more or fewer evens it out.`,
    lastBy: (r, set) => `${r === 'first' ? 'First' : 'Second'} makes the last ban, so set ${set}’s killer counts as that team’s pick.`,
    killers: (n) => `Killers in this draft (${n})`,
    removed: 'Removed from the initial 25',
    added: 'Added',
    same: 'The same 25 killers as “Team vs Team”.',
    swap: 'Choose killers one by one',
    swapHint: 'Changing the number removes or adds killers automatically, as listed above. Choose here exactly who is in.',
    save: 'Make a template from this',
    saveHint: 'Takes these settings to a new template in the editor. Nothing is created until you save, and the original “Team vs Team” and any other template you are editing stay untouched.',
    saveBlocked: 'Fix the errors to make a template from this.',
    templateName: (s, p, b) => `Team match BO${s}, ${p} killers, ${b} bans each`,
  },

  design: {
    presetLead: 'These use the last killer left for the final set. The number of killers is the initial bans, plus the number of sets, plus the extra bans.',
    presetHead: { use: 'Good for', setup: 'Setup', actions: 'Choices and time', why: 'Why' },
    presets: [
      { sets: 1, pool: 9, bans: 3, use: 'Quick qualifiers', why: 'Only one set is played, so bans alone narrow the pool to one killer.' },
      { sets: 3, pool: 11, bans: 3, use: '1v1 and small events', why: 'Easy to follow for newcomers, with little waiting.' },
      { sets: 3, pool: 15, bans: 5, use: 'Standard team matches', why: '5 bans each leave room for preparation, with only 1 extra ban each.' },
      { sets: 3, pool: 25, bans: 5, use: 'Strategic team matches', why: 'A wide choice of killers, and 6 more bans each after the picks.' },
      { sets: 5, pool: 19, bans: 5, use: 'Semifinals and finals', why: '2 picks each bring out favorite killers, with 2 extra bans each.' },
    ],
    presetSetup: (s, p, b) => `BO${s}, ${p} killers, ${b} bans each`,
    tryIt: 'Try in the example',
    good: 'Upside',
    bad: 'Downside',
    recommended: 'Recommended',
    topics: [
      {
        id: 'design-pool',
        options: [
          { name: 'Small (9 to 15)', good: 'Quick, and teams know which killers to practice', bad: 'Matches tend to feature the same killers' },
          { name: 'Large (20 or more)', good: 'More variety, and favorites are more likely to appear', bad: 'More extra bans take longer, and each ban matters less' },
        ],
        pick: 'Start with **11 for 1v1 and 15 for teams**',
        why: 'Both need only 1 extra ban each. Changing the killers from event to event adds variety without making the draft longer.',
      },
      {
        id: 'design-ban',
        options: [
          { name: 'Few (1 to 3 each)', good: 'Easy for newcomers, and favorite killers survive', bad: 'Teams cannot remove every killer they fear' },
          { name: 'Many (5 or more each)', good: 'Rewards preparing for the opponent', bad: 'Needs a larger pool and so takes longer, and favorites rarely survive' },
        ],
        pick: '**3 each for 1v1, 5 each for teams**',
        why: 'Teams can remove the few killers they fear most and still have a real choice. With the same pool, changing this number does not change the total number of choices, only how many bans come before the picks and how many after.',
      },
      {
        id: 'design-order',
        options: [
          { name: 'Alternating (F S F S)', good: 'Clear to viewers, and hard to get wrong', bad: 'The team that acts first is always one step ahead' },
          { name: 'Snake (F S S F)', good: 'Softens the advantage of acting first', bad: 'Teams act twice in a row, which can confuse newcomers' },
        ],
        pick: 'Start with **alternating**. Move to **snake** if acting first proves too strong',
        why: 'In Simple, the order carries on from the bans into the picks. With snake and 3 or 5 initial bans each, **Second picks first**, so tell your players.',
      },
      {
        id: 'design-first',
        options: [
          { name: 'Coin toss', good: 'Fair, and needs no explanation', bad: 'Ignores seeding and earlier results' },
          { name: 'Fixed, or the higher seed chooses', good: 'Rewards results in the group stage', bad: 'You must check who is Team 1 for every match' },
          { name: 'Rights request', good: 'Shares the value of going first and second between the teams', bad: 'Adds a step that has to be explained' },
        ],
        pick: '**Coin toss** in groups, **higher seed chooses** in playoffs',
        why: 'Groups need little overhead. In playoffs this gives earlier results meaning, and letting the team choose means you need not decide whether first or second is better.',
      },
      {
        id: 'design-last',
        options: [
          { name: 'Last killer left', good: 'Shaped by both teams’ bans, so the decider feels fair', bad: 'A large pool needs many extra bans' },
          { name: 'One team picks', good: 'Shorter, and settled on a favorite killer', bad: 'Favors the team that picks the last set' },
        ],
        pick: '**Last killer left** for any odd best-of',
        why: 'Both teams get the same number of picks, and the decider is nobody’s specialty. Choose a pool size that gives both teams the same number of bans.',
      },
      {
        id: 'design-timer',
        options: [
          { name: 'No timer', good: 'Kind to newcomers and team discussion', bad: 'Long thinking delays later matches' },
          { name: 'Timer', good: 'Everyone sees the expected pace', bad: 'If too short, teams cannot talk it over' },
        ],
        pick: '**30 seconds** for 1v1, **45 to 60 seconds** for teams',
        why: 'The timer **only warns at zero**. It never skips a turn or chooses for a team, so write down what happens when time runs out, such as a warning or staff acting for the team. When scheduling, add 5 to 10 minutes to the estimate for joining and getting ready.',
      },
    ],
  },

  recipes: {
    choose: {
      simple: '**Simple**: one coin toss, the same number of bans each, picks, and for an odd number of sets extra bans and the last killer left. The order is alternating or snake.',
      custom: '**Custom**: everything else. It is quickest to build something close in Simple, copy it with {{editor.seq.toCustom}} and change it there.',
    },
    partsLead: 'Custom runs its blocks from top to bottom.',
    partsList: [
      { name: '{{editor.block.phase}}', body: 'A stretch with one First and one Second team. Start a new one where First should be decided again or the timer should change.' },
      { name: 'Steps', body: 'There are four: {{editor.step.ban}}, {{editor.step.pick}}, {{editor.step.randomBan}} and {{editor.step.lastKiller}}. Type a pattern such as “FSSF” next to {{editor.pattern.label}} to add several at once.' },
      { name: '{{editor.phase.first}}', body: 'A fixed team, a coin toss, a team’s choice, a right, or the same as or opposite of an earlier phase.' },
      { name: '{{editor.block.rights}}', body: 'Both teams privately ask for one of two rights, revealed together. You decide what happens if both want the same one.' },
      { name: '{{editor.repeat.label}}', body: 'Runs a phase’s steps several times, and can swap First and Second every round.' },
    ],
    examples: {
      twoSets: {
        want: 'Play only two sets, without the last killer left',
        how: ['In {{editor.seq.simple}}, set {{editor.simple.sets}} to **2**.', 'It ends after 1 pick each. The other killers go unused, and there are no extra bans.'],
      },
      snake: {
        want: 'Ban in the order F S S F',
        how: ['In {{editor.seq.simple}}, set {{editor.simple.order}} to {{editor.simple.snake}}.'],
        watch: 'The picks follow the same order. In this example Second picks first.',
      },
      midBans: {
        want: 'Best of 5 with another round of bans between the picks',
        how: ['In one {{editor.seq.custom}} phase, list 4 bans, 2 picks, 4 bans, 2 picks and the last remaining killer.', 'Put the second half in the order S F to change who chooses first.'],
        watch: 'The pool must match what the steps use up: 13 killers.',
      },
      seed: {
        want: 'Always let the higher seed go first',
        how: ['Set the phase’s {{editor.phase.first}} to {{editor.first.team}} and choose Team 1.', 'For every room, send the higher seed the Team 1 invitation.'],
        watch: 'Use {{editor.room.joinPerTeam}}. With a shared link, players choose their own team.',
      },
      winnerChooses: {
        want: 'Let the coin toss winner choose to go first or second',
        how: ['Set {{editor.phase.first}} to {{editor.first.choice}} and {{editor.first.chooser}} to {{editor.first.chooserToss}}.', 'To let the higher seed choose, set {{editor.first.chooser}} to that team instead.'],
      },
      swapPhase: {
        want: 'Let the team that banned second pick first',
        how: ['Put the bans and the picks in separate phases.', 'Set the second one’s {{editor.phase.first}} to {{editor.first.oppositePhase}} and choose the first phase.'],
      },
      rights: {
        want: 'Split two rights: deciding the ban order, and picking second',
        how: [
          'Put a {{editor.block.rights}} at the top. Right 1 is {{editor.right.chooseFirst}} in the ban phase, and right 2 is {{editor.right.goSecond}} in the pick phase.',
          'Set {{editor.phase.first}} of both phases to {{editor.first.right}}.',
          'Choose what happens if both want the same right: a coin toss, a priority team or submitting again.',
        ],
      },
      repeat: {
        want: 'Three rounds of 1 ban each, swapping who starts every round',
        how: ['Put only one ban for First and one for Second in the phase.', 'Set {{editor.repeat.label}} to **3** and the order to {{editor.repeat.swap}}.'],
        watch: 'The coin toss for First happens only once, before round 1.',
      },
      randomBans: {
        want: 'Remove a few killers at random to begin with',
        how: ['Put one {{editor.step.randomBan}} per killer at the start of the phase.', 'They are drawn during the draft and count as neither team’s ban.'],
      },
      neutralLast: {
        want: 'Count the last killer left as nobody’s pick',
        how: ['Set {{editor.step.credit}} of {{editor.step.lastKiller}} to {{editor.credit.none}}.', 'If the draft also decides starting sides, use a coin toss or a team’s choice for that set.'],
        watch: 'That set has no picking team, so its starting side cannot depend on one.',
      },
    },
    open: 'Open this example in the editor',
    openHint: 'Opens as a new template. The killers are placeholders: choose your own in the killer pool.',
    limitsLead: 'These rules cannot be built today. Here is how to work around them.',
    limits: [
      { rule: 'Steps that depend on who won the last set (such as loser picks)', instead: 'Every step is completed before play. Create a one-set room for each set, and hand out the Team 1 and Team 2 links according to the result.' },
      { rule: 'Hidden or simultaneous killer bans or picks', instead: 'Only rights requests can be private. Use open bans in alternating or snake order.' },
      { rule: 'Banning or picking maps', instead: 'Each killer can have one fixed map. If teams choose maps, settle that outside the room.' },
      { rule: 'Using a killer twice, or a separate pool for each team', instead: 'The pool is shared and each killer is used once. Split the match into separate rooms.' },
      { rule: 'Skipping a turn when time runs out', instead: 'Use a staffed room and have staff act for the team as your rules say.' },
    ],
  },

  check: {
    previewList: [
      '{{editor.pv.sets}} matches the number of sets you set.',
      'Each step belongs to the team your rulebook says.',
      'The number of killers left at the end is what you intended. It is 0 if the draft ends with the last remaining killer. Any other leftover is **not flagged**.',
      'Both teams have the same number of bans.',
    ],
    rehearsal: 'After saving, create a room and run through the whole draft once before the event. To test alone, open one of the invitations in another browser or a private window.',
    errorsLead: 'Problems are listed under {{editor.sec.issues}}, and {{editor.issues.show}} takes you to each one. With an error you can neither save a template nor create a room. A warning only asks you to check.',
    errors: [
      { level: 'error', what: 'More or fewer than one killer is left at “Last remaining killer”', fix: 'Too many: add bans or shrink the pool. Too few: do the opposite. The number left is shown next to every step.' },
      { level: 'error', what: 'The steps fill a different number of sets than you set', fix: 'Picks plus the last remaining killer must equal the number of sets.' },
      { level: 'error', what: 'No killer is left for a step', fix: 'Add killers or remove steps. Check the number of repeats too.' },
      { level: 'error', what: 'First is “Decided by a right”, but no right decides it', fix: 'An earlier rights request must have exactly one right for that phase.' },
      { level: 'error', what: 'The phase referred to comes later', fix: 'Same as and opposite of only work with an earlier phase. Reorder the blocks.' },
      { level: 'error', what: 'No picking team to decide the starting side', fix: 'Use a coin toss or a specific team’s choice for that set.' },
      { level: 'warning', what: 'Many extra bans (more than 4 in Simple)', fix: 'Fine if you have the time. To shorten the draft, reduce the pool to the number shown.' },
      { level: 'warning', what: 'A phase has no steps', fix: 'Remove it, or add its steps.' },
    ],
    saveHead: { unit: 'What', holds: 'Contains', use: 'Use it to' },
    units: [
      { unit: '{{saved.kind.pool}}', holds: 'Killers, and each killer’s map', use: 'Share a season’s killers between several rulesets' },
      { unit: '{{saved.kind.ruleset}}', holds: 'The pool, sequence, sets, starting sides and timer', use: 'Use the same rules in rooms with different settings' },
      { unit: '{{saved.kind.template}}', holds: 'A ruleset and the room settings: type, invitations, names and more', use: '**Create match rooms again and again. Use this when in doubt**' },
    ],
    placesLead: 'There are three places to save.',
    places: [
      { name: '{{saved.where.local}}', body: 'Stays on this device only, and is lost if you clear the site’s data.' },
      { name: '{{saved.where.server}}', body: 'Give co-organizers the {{saved.copyLink}}: they can create rooms or save their own copy, but not change yours. The {{saved.manageLink}} can edit and delete, so keep it among those who manage it. Templates are deleted 30 days after they were last opened or changed, everything else after 7 days.' },
      { name: '{{editor.export}}', body: 'A backup that never expires. Bring it back with {{editor.import}}.' },
    ],
    copyRule: 'A room uses a copy made when it was created. Changing the template later **does not change existing rooms**.',
  },

  run: {
    steps: [
      {
        id: 'run-setup',
        when: 'Before the event',
        points: [
          'For events, set {{editor.room.mode}} to {{editor.room.staffed}}. The two built-in templates are {{editor.room.selfService}}, so change that with {{home.tpl.fork}} and save. **The room type cannot be changed once a room exists.**',
          'Under {{editor.sec.options}}, choose the start, the invitations, the team size and the captain reconnect time. {{editor.room.startStaff}} and {{editor.room.joinPerTeam}} are the safe choices for events.',
          'Press {{home.new.create}} on your template once per match.',
        ],
        note: 'A room that has not started is deleted 24 hours after it was created. Create rooms on the day, not the night before.',
      },
      {
        id: 'run-invite',
        when: 'Check-in',
        points: [
          'Send each team its own invitation only. Whoever opens it enters a display name and joins.',
          '**Keep the staff link among staff.** Anyone who has it can control the whole room.',
          'A room holds 16 members across both teams, plus 4 staff. There is no link for spectators.',
          'If a link goes to the wrong person, replace it under {{room.links.title}}. The old one stops working, but people who joined stay. Use {{room.members.remove}} for anyone who should not be there.',
        ],
      },
      {
        id: 'run-staff',
        when: 'Roles',
        points: [
          'In a {{editor.room.staffed}} room all staff have the same powers. Agree on one person to operate it, so nobody acts twice.',
          'What staff do is recorded in the history.',
          'Staff cannot see the killer a captain is considering, or a rights request before it is revealed.',
        ],
      },
      {
        id: 'run-start',
        when: 'Start',
        points: [
          'One person per team presses {{room.claim}}, then {{room.lobby.readyOff}}.',
          'With {{editor.room.startAuto}} the draft begins when both teams are ready. With {{editor.room.startStaff}} you press {{room.lobby.start}}.',
          'You can also start before both are ready. You get a warning, and the history records it.',
          'Rules can only be changed before the start. Saving with {{room.lobby.editRules}} clears both ready marks, so ask the captains to press ready again.',
        ],
      },
      {
        id: 'run-live',
        when: 'During the draft',
        points: [
          '{{room.staff.pause}} stops the timer and the captains’ actions. {{room.staff.resume}} carries on from there.',
          'If the acting captain disconnects, the timer pauses by itself. After the reconnect time (60 seconds by default) a teammate can take over.',
          'To change captain at once, open {{room.staff.participants}}, choose a member and press {{room.members.makeCaptain}}.',
          'After a coin toss the draft waits for both teams to confirm. If one does not respond, staff can confirm for them.',
        ],
      },
      {
        id: 'run-fix',
        when: 'When something goes wrong',
        points: [
          '**Take back the last choice**: {{room.undo.staff}}. It takes back one team action at a time. Coin tosses, random bans and revealed rights requests keep their results.',
          '**Choose for someone who cannot**: pick the team under {{room.staff.actFor}} and confirm the killer they tell you. Then set it back to {{room.staff.actForNone}}.',
          '**Start over**: {{room.staff.restart}}. Every choice is discarded and coins are tossed again. Type “RESTART” to confirm.',
          '**Call it off**: {{room.staff.abandon}}. There is no result and no way back. The room closes 1 hour later.',
        ],
        note: 'When in doubt, pause first and tell both teams what is happening.',
      },
      {
        id: 'run-result',
        when: 'After the draft',
        points: [
          'Before you finalize, go through each set’s killer, map and starting side with both teams.',
          'To correct something, use {{room.staff.override}}. You can only choose **a killer the draft never used**. If the draft ran down to the last killer there is none, so undo instead.',
          'After {{room.finalize.button}}, **not even staff can change the result**.',
          'Share it with {{result.image.button}} or {{room.finalize.copyLink}}. The result page stays up for 30 days and needs no sign-up.',
        ],
      },
      {
        id: 'run-next',
        when: 'Next match',
        points: [
          'A room holds one draft. Create a new one from the same template and send out the new links.',
          'Who won, which killers were used before and who took part are not carried over. Keep scores and the bracket elsewhere.',
          '{{result.newRoom}} on the result page carries over **the rules only**. To reuse the room settings too, use a template.',
        ],
      },
    ],
    powersHead: { action: 'Action' },
    powers: [
      { action: 'Start', staffed: 'Automatic, or staff (even before both are ready)', self: 'Automatic when both are ready' },
      { action: 'Pause, act for a team, restart', staffed: 'Staff', self: 'Not possible' },
      { action: 'Undo', staffed: 'Staff, or with the other captain’s approval', self: 'With the other captain’s approval' },
      { action: 'Change captain', staffed: 'Staff, or handed over by the captain', self: 'Handed over by the captain' },
      { action: 'Remove a participant', staffed: 'Staff', self: 'Not possible' },
      { action: 'Replace invitations', staffed: 'Staff, until finalized', self: 'The creator, before the start' },
      { action: 'Abandon', staffed: 'Staff', self: 'One captain asks, the other agrees' },
      { action: 'Correct the result', staffed: 'Staff, after all steps and before finalizing', self: 'Not possible (undo instead)' },
      { action: 'Finalize', staffed: 'Staff', self: 'Both captains' },
    ],
  },

  sides: {
    summary: 'Show how to set them',
    points: [
      'The **starting side** is which team plays killer first in a set. Turn on {{editor.sets.draftSides}} under {{editor.sec.sets}}, then choose for each set: the picking team, its opponent, a coin toss or a team’s choice.',
      'When in doubt, use {{editor.side.picker}} for every set. The last killer left counts as a pick of the team that banned last, unless you change it.',
      'A **map** can be given to each killer with {{editor.maps.title}} under {{editor.sec.pool}}. It shows on the set that killer is used in.',
      'The two built-in templates use neither.',
    ],
  },

  faq: [
    { q: 'I cannot save my template', a: 'Press the “Fix problems” button at the bottom to go to the first error. Warnings do not stop you from saving.', to: 'check-errors' },
    { q: '25 killers give me a warning about extra bans', a: 'It is not an error, and you can use the setup as it is. Use fewer killers only if you want a shorter draft.', to: 'example-team' },
    { q: 'I changed the template, but the room still has the old rules', a: 'A room uses a copy made when it was created. Before the start, change it with {{room.lobby.editRules}} in the room, or create a new room from the template.', to: 'check-save' },
    { q: 'I do not see the staff controls', a: 'The room is self-service, or you joined with a participant’s link. Join again with the staff link. A self-service room cannot be turned into a staffed one.', to: 'run-staff' },
    { q: 'A team is suddenly no longer ready', a: 'Saving the rules or room settings clears it, and so does a change of captain. Ask the captain to press ready again.', to: 'run-start' },
    { q: 'Someone cannot join after the start', a: 'With one shared participant link, a team can only be chosen before the start. If latecomers are likely, use one invitation per team.', to: 'run-invite' },
    { q: 'The timer reached zero and nothing happened', a: 'That is how it works: it only warns, and the turn goes on. Wait or act for the team, as your rules say.', to: 'design-timer' },
    { q: 'The wrong killer was confirmed', a: 'Pause, check with both teams, then undo the last action. For an earlier mistake, undo one action at a time.', to: 'run-fix' },
    { q: 'The captain is not coming back', a: 'Make another member captain in the participants list. If the team has nobody else, act for them.', to: 'run-live' },
    { q: 'A finalized result is wrong', a: 'It cannot be changed. Draft again in a new room and share the link to the correct result.', to: 'run-result' },
    { q: 'The room is gone', a: 'Rooms close 24 hours after creation if not started, 24 hours after the last action while drafting, and 7 days after they are finalized. The link to a finalized result works for 30 days.' },
  ],
  more: 'Go to the chapter',
};

export const ORGANIZER_CONTENT: Record<Lang, OrganizerContent> = { en, ja };
