// The text of the room guide (/guide/room): what every setting and control does, whatever the room is
// for. Advice for events belongs in organizerContent.ts. It is long and only this page needs it, so it
// is loaded with the page instead of joining the dictionaries every page carries (i18n/index.tsx).
//
// Marks allowed in the text (guide/Rich.tsx): **strong**, {{key}} for the current name of a button,
// section or setting, and [[anchor]] for a link to a place in the guides.
import type { DraftStageKind, Lang } from '@pb/core';
import type { GuideAnchor, RoomChapterId, RoomPartId } from './anchors';
import type { GuideHead } from './layout';

/** One feature, readable on its own. */
export interface Spec {
  /** Where it is on the screen. */
  where: string;
  what: string;
  choices?: { name: string; body: string }[];
  /** What happens, and how it depends on other settings. */
  rules: string[];
  example?: string;
  see?: GuideAnchor[];
}

/** Parts shown in a form of their own. */
type OwnForm = 'overview-model' | 'overview-life' | 'create-template' | 'create-custom' | 'create-direct' | 'simple-try' | 'check-errors';

interface Way {
  /** When to choose this way. */
  when: string;
  steps: string[];
  action: string;
  see: GuideAnchor[];
}

export interface FlowText {
  toss: string;
  tossBody: string;
  stage: Record<DraftStageKind, string>;
  counts: (first: number, second: number) => string;
  auto: string;
  left: (before: number, after: number) => string;
  leftShort: (n: number) => string;
  legend: string;
  set: (n: number) => string;
}

export interface BuilderText {
  lead: string;
  settings: string;
  settingsHint: string;
  team: string;
  duel: string;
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
  time: string;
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
  templateName: (kind: 'team' | 'duel', sets: number, pool: number, bans: number) => string;
}

export interface RoomContent {
  head: GuideHead;
  leads: Record<RoomChapterId, string>;
  labels: { where: string; rules: string; example: string; action: string; staffed: string; self: string };
  model: {
    lead: string;
    template: { name: string; body: string };
    config: { name: string; body: string };
    ruleset: { name: string; body: string };
    inRuleset: { to: GuideAnchor; name: string; body: string }[];
    copy: string;
    room: { name: string; body: string };
    result: { name: string; body: string };
    points: string[];
  };
  life: { head: [string, string, string]; rows: [string, string, string][]; note: string };
  ways: Record<'create-template' | 'create-custom' | 'create-direct', Way>;
  specs: Record<Exclude<RoomPartId, OwnForm>, Spec>;
  orderExample: string;
  errors: { lead: string; list: { level: 'error' | 'warning'; what: string; fix: string; to?: GuideAnchor }[] };
  powers: { action: string; staffed: string; self: string }[];
  flow: FlowText;
  builder: BuilderText;
}

const ja: RoomContent = {
  head: {
    pageTitle: 'ルーム作成ガイド',
    title: 'ルームの作成・設定ガイド',
    lead: 'ルームの作り方と、すべての設定・操作を画面の順に説明します。どの項目も、そこだけ読んで分かるように書いています。',
    goals: [
      { to: 'overview', title: '仕組みを知りたい', body: 'テンプレート・ルールセット・ルームの関係' },
      { to: 'create', title: 'すぐに作りたい', body: '目的別の3つの最短手順' },
      { to: 'simple-try', title: '数字を試したい', body: 'キラー数やバン数を動かして、手順と時間を見る' },
      { to: 'live', title: 'ルームの操作を知りたい', body: '開始、取り消し、代理操作、結果の確定' },
    ],
  },
  leads: {
    overview: '最初にここだけ読めば、どの画面で何を決めているかが分かります。',
    create: '迷ったら上から順に検討してください。どの方法でも、できるルームは同じです。',
    room: '編集画面の{{editor.sec.room}}で決めます。全員に見える名前と、誰が進行するかの設定です。',
    join: '編集画面の{{editor.sec.options}}で決めます。初めて作る画面では{{editor.advanced}}の中にあります。',
    pool: '編集画面の{{editor.sec.pool}}で決めます。ルールセットに含まれます。',
    simple: '編集画面の{{editor.sec.sequence}}で{{editor.seq.simple}}を選んだときの設定です。1回のコイントスで始まる標準的な形式なら、これで足ります。',
    custom: '編集画面の{{editor.sec.sequence}}で{{editor.seq.custom}}を選んだときの設定です。順番を自由に組めます。',
    sides: '編集画面の{{editor.sec.sets}}で決めます。',
    timer: '編集画面の{{editor.sec.timer}}で決めます。',
    check: '編集画面の下のほうにある{{editor.sec.preview}}と{{editor.sec.issues}}の見方です。',
    save: '作った設定を次も使う方法と、ほかの人に渡す方法です。',
    live: 'ルームを作ったあとの操作です。できることは[[room-type]]で変わります。',
  },
  labels: { where: '場所', rules: '動作と制約', example: '例', action: '操作', staffed: 'スタッフ進行', self: 'セルフ進行' },

  model: {
    lead: '設定は大きく2つに分かれます。**誰がどう参加するか**（ルーム設定）と、**何をどの順で選ぶか**（ルールセット）です。両方をまとめて保存したものがテンプレートです。',
    template: { name: 'テンプレート', body: '同じ設定のルームを何度も作るためのひな形' },
    config: { name: 'ルーム設定', body: 'ルームの種類、名前、招待方法、人数、開始方法、再接続猶予' },
    ruleset: { name: 'ルールセット', body: 'ドラフトの中身' },
    inRuleset: [
      { to: 'pool', name: 'プール', body: '使うキラーとマップ' },
      { to: 'simple', name: '手順', body: 'バンとピックの順番' },
      { to: 'sides', name: 'セット・先キラー', body: '何セット行うか' },
      { to: 'timer', name: 'タイマー', body: '1手あたりの目安' },
    ],
    copy: '作成時に\u200bコピー',
    room: { name: 'ルーム', body: '参加者が集まる場所。ドラフトは1ルームで1回' },
    result: { name: '結果', body: '確定した内容。変更できない共有ページ' },
    points: [
      'ルームは、作成した時点の設定の**コピー**を持ちます。後からテンプレートを直しても、作成済みのルームは変わりません。',
      '逆に、ルームの中でルールを直しても、元のテンプレートは変わりません。',
      'テンプレートは必須ではありません。1回だけなら、ルームを直接作れます（[[create-direct]]）。',
    ],
  },
  life: {
    head: ['もの', '残る期間', '数え始め'],
    rows: [
      ['開始していないルーム', '24時間', '作成したとき'],
      ['進行中のルーム', '24時間', '最後の操作'],
      ['結果を確定したルーム', '7日', '確定したとき'],
      ['中止したルーム', '1時間', '中止したとき'],
      ['結果ページ', '30日', 'ドラフトが完了したとき'],
      ['サーバーに保存したテンプレート', '30日', '最後に開いたか変更したとき'],
      ['サーバーに保存したルールセット・プール', '7日', '最後に開いたか変更したとき'],
      ['このブラウザに保存したもの', '期限なし', 'サイトデータを消すと失われます'],
    ],
    note: '長く残したい設定は[[save-json]]で手元に置き、長く残したい結果は画像かテキストで保存してください。',
  },

  ways: {
    'create-template': {
      when: '標準の形式でよく、すぐに始めたいとき。',
      steps: [
        'ホームで「1v1」か「Team vs Team」の{{home.new.create}}を押す。',
        'ボット対策の確認が終わると、ルームが自動でできる。',
        '表示された招待リンクを相手に送り、自分も参加者用のリンクから入る。',
      ],
      action: 'ホームを開く',
      see: ['live-invite', 'live-lobby'],
    },
    'create-custom': {
      when: '同じ設定で何度も対戦するとき。',
      steps: [
        'ホームで近いテンプレートの{{home.tpl.fork}}を押す。コピーが開くので、元は変わらない。',
        'キラーや手順、ルームの種類などを変え、{{editor.sec.preview}}で流れを確かめる。',
        '{{home.tpl.save}}を押し、名前と保存先を選ぶ。',
        'ホームの{{home.savedTitle}}に並ぶ。対戦のたびに{{home.new.create}}を押す。',
      ],
      action: '「1v1」のコピーを開く',
      see: ['save-units', 'save-places'],
    },
    'create-direct': {
      when: '1回しか使わない設定のとき。ルールを試すとき。',
      steps: [
        'ホームで{{home.customRoom}}を押す。',
        '{{editor.room.roomTitle}}と両チームの名前を入れる。必須なのはこれだけ。',
        'ルールを変えるなら{{editor.advanced}}を開く。触らなければ、全キラー・各3バン・2セットになる。',
        '画面下の{{home.new.create}}を押す。',
      ],
      action: 'カスタムルームを作る',
      see: ['room-names', 'simple-settings'],
    },
  },

  specs: {
    'room-type': {
      where: '{{editor.sec.room}} → {{editor.room.mode}}',
      what: '進行を助けるスタッフを置くか、参加者だけで進めるかを決めます。',
      choices: [
        { name: '{{editor.room.staffed}}', body: '作成者のリンクは**スタッフリンク**です。開始、一時停止、取り消し、代理操作、結果の確定などができます。' },
        { name: '{{editor.room.selfService}}', body: '作成者のリンクは**設定リンク**です。開始前の設定変更と招待だけができ、開始後は見るだけになります。結果は両キャプテンが確定します。' },
      ],
      rules: [
        '**ルームを作った後は変えられません。**',
        'スタッフ進行でも、開始が手動になるわけではありません。手動にするには、[[join-start]]も{{editor.room.startStaff}}にします。',
        '用意された2つのテンプレートはセルフ進行、新しく作るルームとテンプレートの初期値はスタッフ進行です。',
        'スタッフは4人までで、全員が同じ権限を持ちます。',
      ],
      example: '友だちとの1v1ならセルフ進行。ミスを直せる第三者がいるならスタッフ進行。',
      see: ['live-powers', 'plan-order'],
    },
    'room-title': {
      where: '{{editor.sec.room}} → {{editor.room.roomTitle}}（テンプレートでは{{editor.template.titleText}}）',
      what: '参加画面、ルーム、結果ページに出る名前です。',
      rules: [
        'ルームを直接作るときは必須で、80文字までです。',
        'テンプレートでは空欄にできます。その場合は、テンプレートの名前がルーム名になります。',
        '{{editor.template.appendDate}}をオンにすると、作成した日付が後ろに付きます。',
      ],
      example: '「春カップ」に日付を付けると「春カップ · 2026-04-05」になります。',
    },
    'room-names': {
      where: '{{editor.sec.room}} → {{editor.room.sideNames}}',
      what: '両チームの名前を誰が決めるかを選びます。',
      choices: [
        { name: '{{editor.room.sideNames.fixed}}', body: '作成者が両方の名前を入力します。どちらも必須です。' },
        { name: '{{editor.room.sideNames.captain}}', body: '各キャプテンが、開始前のルームで自分のチームに名前を付けます。付けなければ「チーム1」「チーム2」と出ます。' },
        { name: '{{editor.room.sideNames.player}}', body: '1v1向け。参加した人の表示名が、そのままチームの名前になります。' },
      ],
      rules: [
        '{{editor.room.sideNames.player}}を選ぶと、[[join-size]]は1人に固定されます。',
        'プレイヤー名は、結果ページ・画像・ダウンロードにも載ります。ほかの方式では、参加者の表示名は共有される結果に載りません。',
        '両チームが同じ名前だと警告が出ます。作成はできます。',
        'チーム名は40文字、表示名は32文字までです。',
      ],
      example: '毎回違うチームが使うテンプレートなら{{editor.room.sideNames.captain}}。名前を入れ直す手間がなくなります。',
      see: ['join-size', 'live-lobby'],
    },

    'join-start': {
      where: '{{editor.sec.options}} → {{editor.room.startMode}}',
      what: 'ドラフトが始まるきっかけを決めます。',
      choices: [
        { name: '{{editor.room.startAuto}}', body: '両チームのキャプテンが準備完了にすると、すぐに始まります。' },
        { name: '{{editor.room.startStaff}}', body: '準備完了がそろっても待ち、スタッフが{{room.lobby.start}}を押すと始まります。' },
      ],
      rules: [
        '{{editor.room.startStaff}}を選べるのは、[[room-type]]が{{editor.room.staffed}}のときだけです。**2つとも設定して初めて手動開始になります。**',
        'セルフ進行は必ず自動で始まります。',
        'スタッフ進行なら、どちらの設定でも、準備完了を待たずにスタッフが開始できます。確認が出て、履歴に残ります。',
      ],
      example: '実況の合図で始めるなら「スタッフ進行＋スタッフが開始」。運営は見守るだけなら「スタッフ進行＋自動」。',
      see: ['live-lobby'],
    },
    'join-invite': {
      where: '{{editor.sec.options}} → {{editor.room.joinMode}}',
      what: '参加者に配るリンクの形です。',
      choices: [
        { name: '{{editor.room.joinPerTeam}}', body: 'リンクが2つできます。開いた人は、そのチームに入ります。1v1では、どちら側になるかが先に決まります。' },
        { name: '{{editor.room.joinOpen}}', body: 'リンクは1つです。入った人が自分でチームを選びます。{{editor.room.sideNames.player}}なら、先に入った2人が席に着きます。' },
      ],
      rules: [
        '共通リンクでチームを選べるのは**開始前だけ**です。開始後に入った人は見るだけになり、プレイヤー名を使うルームでは入れません。',
        'チームごとのリンクなら、ドラフトの途中からでもそのチームに入れます。',
        '開始前のルームで招待方法を変えると、リンクが新しくなり、古いリンクは使えなくなります。',
        '観戦専用のリンクはありません。',
      ],
      example: 'チーム1を必ず予選上位にするなら、チームごとのリンクが必要です。共通リンクでは参加者が選べてしまいます。',
      see: ['live-invite', 'custom-first'],
    },
    'join-size': {
      where: '{{editor.sec.options}} → {{editor.room.teamSize}}',
      what: '1チームに入れる人数の上限です。',
      choices: [
        { name: '{{editor.room.teamSizeOff}}', body: 'ルーム全体の上限（両チーム合わせて16人）まで入れます。' },
        { name: '{{editor.room.teamSizeOn}}', body: '1〜16人で指定します。満員のチームには入れません。' },
      ],
      rules: [
        '上限は入るときだけ働きます。後から小さくしても、すでにいる人は外れません。',
        '**1人にすると、入った人が自動でキャプテンになります。**{{room.claim}}を押す手順はありません。',
        '1人のチームで、その人が切断したまま[[join-grace]]を過ぎると、招待リンクから入った別の人が席を引き継げます。',
        '16人とは別に、スタッフが4人まで入れます。',
      ],
      example: '5人チームに控え1人なら6。1v1は1です。',
      see: ['join-grace'],
    },
    'join-grace': {
      where: '{{editor.sec.options}} → {{editor.room.grace}}',
      what: 'キャプテンの接続が切れたとき、チームメイトが交代できるようになるまでの秒数です。',
      rules: [
        '15〜300秒で、初期値は60秒です。',
        '手番のキャプテンが切断すると、タイマーは自動で止まります。',
        '猶予の間に戻れば、そのまま続けられます。過ぎると、チームメイトが{{room.claim}}を押せます。自動では交代しません。',
        'キャプテンがまだいないチームでは、待たずにキャプテンになれます。',
        'スタッフは、猶予を待たずにキャプテンを変えられます。',
      ],
      example: '回線が不安定な参加者がいるなら90〜120秒。テンポを優先するなら30秒。',
      see: ['live-staff', 'timer-zero'],
    },

    'pool-killers': {
      where: '{{editor.sec.pool}}',
      what: 'このドラフトでバン・ピックできるキラーの一覧です。両チームで共有します。',
      rules: [
        '1体は1回だけ使えます。バンでもピックでも、使ったキラーは一覧から外れます。',
        '必要な数は手順で決まります。足りないとエラー、「最後に残ったキラー」の時点で1体にならないときもエラーです。',
        '検索は、日本語でも英語でも、略称でもできます。',
        'プールだけを保存して、ほかのルールで使い回せます。',
        'チーム別のプールや、同じキラーの再使用はできません。',
      ],
      example: '各3バン・3セットのシンプルなら、最少は9体（6バン＋3セット）、11体なら追加バンが各1回です。',
      see: ['simple-math', 'pool-maps', 'design-pool'],
    },
    'pool-maps': {
      where: '{{editor.sec.pool}} → {{editor.maps.title}}',
      what: 'キラーごとに、使うマップを好きな数だけ設定できます。任意です。',
      rules: [
        '0個ならマップなし、1個ならそのキラーのセットで自動的に使われます。2個以上なら、チームが[[pool-map-draft]]で1つに決めます。',
        '決まったマップは、そのセットと結果に表示されます。',
        '複数のキラーに同じマップを付けられます。',
        'プールから外したキラーのマップは、ルームには引き継がれません。',
        '同じキラーに同じマップは1回だけ設定できます。',
      ],
      example: 'トラッパーに「コール・タワー 1」を付けると、トラッパーが選ばれたセットに「コール・タワー 1」と出ます。',
      see: ['pool-map-draft'],
    },
    'pool-map-draft': {
      where: '{{editor.sec.maps}}',
      what: 'マップが2つ以上あるキラーのセットで、使うマップを1つに決めます。そうしたキラーがいないときは、何も起こりません。',
      choices: [
        { name: '{{editor.mapDraft.afterPick}}', body: 'キラーが決まった直後に、そのセットのマップを決めてから次へ進みます。ピック扱いのチームがいる「最後に残ったキラー」も同じです。' },
        { name: '{{editor.mapDraft.afterKillers}}', body: 'キラーの手順をすべて終えてから、セット順に決めます。先キラーはその後です。' },
      ],
      rules: [
        '決め方は、マップ候補の数ごとに設定します。プールのキラーが実際に持つ候補数だけが並び、キラーやマップを変えると一覧も変わります。',
        '**キラーが決まると、候補数に合うルールが自動で使われます。**0個はマップなし、1個は自動で決定です。2個以上は「{{editor.mapRule.picker}}」「{{editor.mapRule.opponent}}」「{{editor.mapRule.veto}}」から選びます。変更しなければ、ピックしたチームが選びます。',
        '候補数の横のキラー数を押すと、対象のキラーを確認できます。',
        '「{{editor.mapRule.veto}}」では、先にバンするチーム、バンの合計回数、最後に選ぶチームを決めます。バンは候補数より1少ない回数までです。',
        '**残りが1つになった時点で決まります。**上限までバンする設定では、最後に選ぶチームの設定はありません。',
        '以前のセットごとの設定は、エディタで開くと候補数ごとの設定に置き換わります。セットによって決め方が違っていたときは、セット1の決め方になり、警告が出ます。',
        'バンはそのセットだけに有効です。同じマップを別のセットでも使えます。',
        '「ピックしたチーム」がいないと決められないため、「最後に残ったキラー」をどちらのピックにもしない設定とは併用できません。',
      ],
      example: '候補2個は「ピックしたチームが選ぶ」、候補4個は「相手から交互に計2回バンし、ピックしたチームが残り2つから選ぶ」のように、分けて設定できます。',
      see: ['pool-maps', 'live-fix'],
    },

    'simple-settings': {
      where: '{{editor.sec.sequence}} → {{editor.seq.simple}}',
      what: '3つの数字と順番だけで手順を作ります。最初に1回コイントスをして、勝った側が先攻です。',
      choices: [
        { name: '{{editor.simple.bans}}', body: 'ピックの前に、各チームが行うバンの数です。' },
        { name: '{{editor.simple.sets}}', body: '1〜15。偶数なら全セットをピックし、奇数なら最後のセットに「最後に残った1体」を使います。' },
        { name: '{{editor.simple.order}}', body: '{{editor.simple.alternating}}か{{editor.simple.snake}}。詳しくは[[simple-order]]。' },
      ],
      rules: [
        '流れは「バン → ピック → 追加バン → 最後の1体」です。追加バンと最後の1体があるのは、奇数セットだけです。',
        '偶数セットでは、使わなかったキラーが残ります。エラーにはなりません。',
        '{{editor.seq.simple}}と{{editor.seq.custom}}は切り替えても、それぞれの内容が残ります。',
        '{{editor.seq.toCustom}}を押すと、今の手順をカスタムへ写します。前に作ったカスタムの手順は上書きされます。',
      ],
      example: '初期値は各3バン・2セット。バン6回とピック2回で終わります。',
      see: ['simple-math', 'custom-blocks'],
    },
    'simple-math': {
      where: '{{editor.sec.sequence}} → {{editor.seq.simple}}の説明欄',
      what: '奇数セットでは、最後に1体だけ残るまで追加のバンが続きます。その回数は、キラー数から決まります。',
      rules: [
        '**追加バン ＝ キラー数 −（各チームのバン × 2）− セット数**',
        '0なら、ピックの直後に最後の1体が決まります。',
        'マイナスはエラーです。その数だけキラーを足すか、バンを減らします。',
        '4回を超えると警告が出ますが、そのまま使えます。',
        '奇数だと、片方のチームのバンが1回多くなります。{{editor.simple.alternating}}なら先攻、{{editor.simple.snake}}ならバン数とセット数によって後攻のこともあります。そろえるには、キラー数を1体増減します。',
        '奇数セットの操作回数は、いつも**キラー数 − 1**です。バン数を変えても、合計の長さは変わりません。',
      ],
      example: '11体・各3バン・3セット：11 − 6 − 3 ＝ 追加バン2回（各1回）。操作は10回。25体・各5バン・3セット：追加バン12回、操作は24回。',
      see: ['simple-try', 'design-pool'],
    },
    'simple-order': {
      where: '{{editor.sec.sequence}} → {{editor.simple.order}}',
      what: '先攻と後攻が、どの順で動くかを決めます。',
      choices: [
        { name: '{{editor.simple.alternating}}', body: '先・後・先・後…と1手ずつ交代します。' },
        { name: '{{editor.simple.snake}}', body: '先・後・後・先・先・後・後・先…と、2手ずつ折り返します。' },
      ],
      rules: [
        '順番は、バンからピック、追加バンまで**途切れずに続きます**。ピックの初めで先攻に戻るわけではありません。',
        'そのためスネークで各チームのバンが奇数だと、**後攻が先にピックします**。',
        'バンとピックで先攻を変えたいときは、カスタムでフェーズを分けます。',
      ],
      example: 'スネーク・各3バン：バンは「先後後先先後」、続くピックは「後先」。各4バンなら、ピックは「先後」です。',
      see: ['custom-first', 'design-order'],
    },

    'custom-blocks': {
      where: '{{editor.sec.sequence}} → {{editor.seq.custom}}',
      what: 'ブロックを並べて、上から順に実行します。ブロックは、フェーズと権利リクエストの2種類です。',
      choices: [
        { name: '{{editor.block.phase}}', body: '先攻と後攻が決まった一区切り。中にバンやピックの手順を並べます。' },
        { name: '{{editor.block.rights}}', body: '両チームが、後のフェーズに関する権利を非公開で希望します。' },
      ],
      rules: [
        'フェーズを分けるのは、**先攻を決め直したいとき**と**タイマーを変えたいとき**です。それ以外は1つにまとめられます。',
        'ブロックには名前を付けられ、順番を変えたり複製したりできます。',
        'フェーズごとに{{editor.phase.timer}}を、全体と同じ・なし・個別の秒数から選べます。',
        '上限は、ブロック30個、1フェーズ120手順、全体で200手順です。繰り返しも数に入ります。',
        '「ピックの数＋最後に残ったキラー」を、{{editor.seq.setCount}}と同じにします。',
      ],
      example: '近い形をシンプルで作り、{{editor.seq.toCustom}}で写してから直すのが早道です。',
      see: ['custom-first', 'custom-steps', 'recipes-list'],
    },
    'custom-first': {
      where: '{{editor.seq.custom}} → フェーズの{{editor.phase.first}}',
      what: 'そのフェーズの先攻をどう決めるかです。フェーズごとに選べます。',
      choices: [
        { name: '{{editor.first.team}}', body: 'いつもチーム1、またはチーム2が先攻です。' },
        { name: '{{editor.first.toss}}', body: '勝ったチームが先攻です。' },
        { name: '{{editor.first.choice}}', body: '決まったチーム、またはコイントスの勝者が、先攻にするチームを選びます。' },
        { name: '{{editor.first.right}}', body: '前にある権利リクエストの結果で決まります。' },
        { name: '{{editor.first.samePhase}}', body: '前のフェーズと同じ先攻です。' },
        { name: '{{editor.first.oppositePhase}}', body: '前のフェーズの後攻が、ここでは先攻です。' },
      ],
      rules: [
        '「同じ」と「逆」で指定できるのは、**それより前にあるフェーズだけ**です。並べ替えて後ろになると、エラーになります。',
        '{{editor.first.right}}には、そのフェーズを対象にした権利が、前にちょうど1つ必要です。',
        'チーム1・チーム2に意味を持たせるなら、[[join-invite]]を{{editor.room.joinPerTeam}}にします。',
      ],
      example: 'バンの後攻に先にピックさせる：バンとピックを2つのフェーズに分け、2つ目を「1つ目の逆」にします。',
      see: ['custom-rights', 'design-first'],
    },
    'custom-steps': {
      where: '{{editor.seq.custom}} → フェーズの手順',
      what: 'フェーズの中で行う操作です。上から1つずつ進みます。',
      choices: [
        { name: '{{editor.step.ban}}', body: '先攻か後攻が1体を外します。' },
        { name: '{{editor.step.pick}}', body: '先攻か後攻が1体を選び、次の空いているセットに入ります。' },
        { name: '{{editor.step.randomBan}}', body: '残りからランダムに1体を外します。どちらのチームのバンにもなりません。' },
        { name: '{{editor.step.lastKiller}}', body: '残った1体が、次の空いているセットに入ります。' },
      ],
      rules: [
        '{{editor.step.lastKiller}}は、**残りがちょうど1体**でないとエラーです。',
        '{{editor.step.lastKiller}}には{{editor.step.credit}}があり、最後にバンしたチーム・その相手・どちらでもない、から選びます。先キラーの決まり方に影響します。',
        '「最後にバンしたチーム」にするには、それより前にチームのバンが必要です。ランダムバンは数えません。',
        '{{editor.pattern.label}}に「先後後先」や「FSSF」と入れると、まとめて追加できます。',
        'すべて公開で、1手ずつです。同時や非公開のバン・ピックはできません。',
      ],
      example: 'BO3・11体：バン「先後先後先後」→ ピック「先後」→ バン「先後」→ 最後に残ったキラー。',
      see: ['sides-rules', 'custom-repeat'],
    },
    'custom-repeat': {
      where: '{{editor.seq.custom}} → フェーズの{{editor.repeat.label}}',
      what: 'フェーズの手順を、まとめて何回か行います。',
      choices: [
        { name: '{{editor.repeat.same}}', body: '毎回同じ順番で行います。' },
        { name: '{{editor.repeat.swap}}', body: '2回目、4回目…で先攻と後攻が入れ替わります。' },
      ],
      rules: [
        '1〜50回です。手順の上限には、繰り返した後の数で数えます。',
        '先攻を決めるのは、**1回目の前に1度だけ**です。毎回コイントスをするなら、フェーズを分けます。',
      ],
      example: '「先・後」のバンを3回、入れ替えありで繰り返すと「先後・後先・先後」になります。',
    },
    'custom-rights': {
      where: '{{editor.seq.custom}} → {{editor.seq.addRights}}',
      what: '2つの権利を用意し、両チームが欲しいほうを非公開で提出します。提出がそろうと同時に公開します。',
      choices: [
        { name: '{{editor.right.chooseFirst}}', body: '対象のフェーズで、どちらを先攻にするかを選べます。' },
        { name: '{{editor.right.goFirst}}', body: '対象のフェーズで先攻になります。' },
        { name: '{{editor.right.goSecond}}', body: '対象のフェーズで後攻になります。' },
      ],
      rules: [
        '希望が分かれたら、両方ともかないます。',
        '重なったときは{{editor.rights.clash}}の設定に従います。コイントス、優先チーム、1回だけ再提出（また重なればコイントス）の3つです。取れなかったチームは、残りの権利を得ます。',
        '2つの権利は、**別々の、後にあるフェーズ**を対象にします。対象のフェーズは、先攻を{{editor.first.right}}にします。',
        '公開前の提出内容は、スタッフにも相手にも見えません。',
      ],
      example: '権利1「バンの順番を決める」、権利2「後からピックする」。早く動きたいチームと、相手を見てから選びたいチームで分け合えます。',
      see: ['custom-first', 'recipes-list'],
    },

    'sides-sets': {
      where: 'シンプルは{{editor.simple.sets}}、カスタムは{{editor.seq.setCount}}',
      what: '対戦するセットの数です。ピックした順に、セット1、2、3…と埋まります。',
      rules: [
        '1〜15です。BO3なら3、BO5なら5と、**最大のセット数**を入れます。',
        '全セットのキラーを、対戦を始める前に決めます。2連勝して3セット目がなくなっても問題ありません。',
        '前のセットの勝敗で、次の手順を変えることはできません。',
        '勝敗やスコアは記録しません。',
      ],
      example: 'BO3のシンプル：セット1は先に選んだ側のピック、セット2は相手のピック、セット3は最後の1体。',
      see: ['recipes-limits', 'plan-tool'],
    },
    'sides-rules': {
      where: '{{editor.sec.sets}} → {{editor.sets.draftSides}}',
      what: '先キラーは、そのセットで先にキラー側をプレイするチームです。ドラフトで決めるなら、オンにしてセットごとに選びます。',
      choices: [
        { name: '{{editor.side.picker}}', body: 'そのセットのキラーを選んだチームが先です。' },
        { name: '{{editor.side.opponent}}', body: 'その相手が先です。' },
        { name: '{{editor.side.toss}}', body: '手順がすべて終わった後に決めます。' },
        { name: 'チームが選ぶ', body: 'ピックした側、その相手、チーム1、チーム2のいずれかが、手順の後に選びます。' },
        { name: '{{editor.side.none}}', body: 'そのセットだけ、ルームの外で決めます。' },
      ],
      rules: [
        'オフなら、先キラーはどこにも出ません。用意された2つのテンプレートはオフです。',
        '最後の1体は、既定では**最後にバンしたチームのピック扱い**です。',
        'ピック扱いのチームがいないセットでは、「ピックしたチーム」や「その相手」を使えません。コイントスか、決まったチームの選択にします。',
        '{{editor.sets.applyFirst}}で、セット1の決め方を全セットに写せます。',
      ],
      example: 'セット1・2は「ピックしたチームが先」、決着のセット3だけ「コイントス」。',
      see: ['custom-steps'],
    },

    'timer-default': {
      where: '{{editor.sec.timer}}、カスタムではフェーズの{{editor.phase.timer}}も',
      what: '1手ごとのカウントダウンです。手番が変わるたびに、最初から数え直します。',
      choices: [
        { name: '{{editor.timer.off}}', body: '時間を表示しません。初期値です。' },
        { name: '{{editor.timer.on}}', body: '5〜3600秒。オンにすると、まず30秒になります。' },
      ],
      rules: [
        'カスタムでは、フェーズごとに「全体と同じ」「なし」「個別の秒数」を選べます。',
        'バンとピックだけでなく、先攻を選ぶ番や、権利を提出する番にも付きます。',
        'コイントスの結果を両チームが確認している間は、数えません。',
      ],
      example: '全体を60秒にして、バンのフェーズだけ30秒にする。',
      see: ['design-timer', 'custom-blocks'],
    },
    'timer-zero': {
      where: 'ルームの画面上部',
      what: 'タイマーは目安です。0になると警告が出ますが、**スキップも自動選択もしません**。手番はそのまま続きます。',
      rules: [
        '手番のキャプテンが切断すると自動で止まり、戻るか交代すると続きから動きます。',
        'スタッフが{{room.staff.pause}}を押すと止まり、{{room.staff.resume}}で続きから動きます。',
        '0になった後どうするかは、参加者同士かスタッフが決めます。',
      ],
      example: '時間切れでスタッフが代わりに選ぶ、と決めておくなら、スタッフ進行にして代理操作を使います。',
      see: ['live-staff', 'prepare-rules'],
    },

    'check-preview': {
      where: '{{editor.sec.preview}}',
      what: '今の設定で、誰が何をするかを最初から最後まで並べたものです。手順ごとに、残りのキラー数が出ます。',
      choices: [
        { name: '{{editor.pv.sets}}', body: '「決まる数／設定した数」です。同じ数なら正しく組めています。' },
        { name: '{{editor.pv.left}}', body: '最後の1体で終わる形式なら0。ピックで終わる形式では、余った数が出ます。' },
        { name: '{{editor.pv.items}}', body: '担当と順番が、考えたとおりかを上から読みます。' },
      ],
      rules: [
        'コイントスで決まる部分は、チーム名ではなく先攻・後攻で表示します。',
        '**使わずに余ったキラーは警告されません。**意図した数かどうかを、ここで確かめてください。',
        '先攻と後攻のバンの回数がそろっているかも、数えておくと安心です。',
      ],
      example: '15体・各3バン・2セットなら、セット2／2、残り7体。余りは意図どおりです。',
      see: ['check-errors', 'prepare-rehearsal'],
    },

    'save-units': {
      where: 'テンプレート画面の{{home.tpl.save}}、ルーム作成画面の{{editor.toolbar.ruleset}}欄、{{editor.sec.pool}}',
      what: '何を次も使いたいかで、保存する単位を選びます。迷ったらテンプレートです。',
      choices: [
        { name: '{{saved.kind.template}}', body: 'ルーム設定とルールセットの全部。ボタン1つで同じルームを作れます。' },
        { name: '{{saved.kind.ruleset}}', body: 'プール、手順、セット、先キラー、タイマー。ルームの種類や招待方法は**入りません**。' },
        { name: '{{saved.kind.pool}}', body: 'キラーと、キラーごとのマップだけ。' },
      ],
      rules: [
        'エラーが残っていると、テンプレートは保存できません。警告だけなら保存できます。',
        '編集中の内容は、保存しなくても**このタブを閉じるまで**残ります。テンプレートごとに別々に残るので、混ざりません。',
        '保存済みのものを直しても、作成済みのルームは変わりません。',
      ],
      example: '使用キラーだけがシーズンで変わるなら、プールを分けて保存し、テンプレートに読み込みます。',
      see: ['save-places', 'overview-model'],
    },
    'save-places': {
      where: '保存するときの{{saved.where}}',
      what: '自分だけが使うか、別の端末やほかの人とも使うかで選びます。',
      choices: [
        { name: '{{saved.where.local}}', body: 'この端末のこのブラウザだけに残ります。サイトデータを消すと失われます。' },
        { name: '{{saved.where.server}}', body: 'リンクが2つできます。{{saved.manageLink}}は編集と削除ができ、{{saved.copyLink}}は使うだけです。' },
      ],
      rules: [
        '人に渡すのは{{saved.copyLink}}です。受け取った人は、ルームの作成と自分用の保存ができますが、元は変えられません。',
        '{{saved.manageLink}}を知っている人は、誰でも変更と削除ができます。なくすと編集できなくなります。',
        'サーバーの保存には期限があります。最後に開くか変更してから、テンプレートは30日、ルールセットとプールは7日です。',
        'テンプレートからルームを作るときは、いつもサーバーの最新版を使います。',
      ],
      example: '大会のスタッフには管理用リンク、参加チームの練習用にはコピー用リンク。',
      see: ['overview-life', 'save-json'],
    },
    'save-json': {
      where: '編集画面の{{editor.export}}と{{editor.import}}、ホームの{{home.import}}',
      what: '設定をファイルにして、手元に残したり人に渡したりできます。期限はありません。',
      rules: [
        'ホームでは、テンプレート・ルールセット・プールの3種類とも読み込めます。',
        '新しいルームの編集中にテンプレートを読み込むと、ルーム設定もルールも置き換わります。**開始前のルームで読み込んだときは、ルールだけ**が変わります。',
        'マップのないプールを読み込んだときは、今のマップが残ります。',
        '読み込みは、直後なら取り消せます。',
        'エラーのあるテンプレートは、ホームでは読み込めません。新しいテンプレートの画面で読み込んで直します。',
        'ルールセットのファイルには、ルームの種類や招待方法が入りません。まるごと渡すならテンプレートを書き出します。',
      ],
      example: '大会が終わったら、テンプレートをJSONで保存しておくと、期限を気にせず次回も使えます。',
      see: ['save-units'],
    },

    'live-invite': {
      where: 'ルームの{{room.links.title}}',
      what: '参加者は、リンクを開いて表示名を入れるだけです。登録はいりません。',
      rules: [
        '**自分も対戦するなら、参加者用のリンクから入ります。**スタッフリンクや設定リンクで入っても、プレイヤーにはなりません。',
        '1つのブラウザで持てる役割は、ルームごとに1つです。別のリンクで{{room.join.asNew}}を選ぶと、そのブラウザの役割が入れ替わります。前の自分は、切断した参加者として残ります。',
        'スタッフとプレイヤーを同時に試すときは、別のブラウザかシークレットウィンドウを使います。',
        '切断しても、同じブラウザで開き直せば元の役割に戻れます。',
        '{{room.links.regenerate}}で古いリンクを止められます。入った人は残るので、必要なら{{room.members.remove}}で外します。',
        'リンクを再発行できるのは、スタッフなら確定まで、セルフ進行の作成者なら開始前までです。',
      ],
      example: '{{room.members.remove}}では、その人が使ったリンクも一緒に取り替えられます。入り直されると困るときは、オンのままにします。',
      see: ['join-invite', 'run-invite'],
    },
    'live-lobby': {
      where: '開始前のルーム',
      what: 'キャプテンを決め、両チームが準備完了にすると始められます。',
      rules: [
        '各チームの1人が{{room.claim}}を押し、続けて{{room.lobby.readyOff}}を押します。',
        '**人数の上限が1人のチームでは、入った人が自動でキャプテンになる**ので、準備完了だけで構いません。今いるのが1人なだけでは、自動になりません。',
        '自動開始なら、両方そろった時点で始まります。スタッフ開始なら{{room.lobby.start}}を待ちます。',
        'ルールとルーム設定は、開始前だけ{{room.lobby.editRules}}で変えられます。保存すると**両チームの準備完了が外れます**。',
        'キャプテンが交代しても、準備完了は外れます。チーム名を変えただけなら外れません。',
      ],
      example: '準備完了が勝手に外れたように見えたら、ルールの保存かキャプテンの交代が原因です。もう一度押してもらいます。',
      see: ['join-start', 'room-names'],
    },
    'live-powers': {
      where: 'ルーム全体',
      what: 'ルームの種類ごとに、その操作を誰ができるかの一覧です。',
      rules: [
        'スタッフの操作は、すべて履歴に残ります。',
        'キャプテンが確定前に選んでいるキラーは、味方だけに見えます。スタッフにも相手にも見えません。',
        'キャプテン以外のメンバーは、見ることはできますが、バンやピックはできません。',
        '操作が見当たらないときは、セルフ進行のルームか、参加者用のリンクで入っています。',
      ],
      see: ['room-type', 'run-staff'],
    },
    'live-staff': {
      where: '{{room.staff.title}}（スタッフ進行のみ）',
      what: '進行を止める、代わりに選ぶ、キャプテンを変えるための操作です。',
      choices: [
        { name: '{{room.staff.pause}}・{{room.staff.resume}}', body: 'タイマーと、すべての手番の操作を止めます。再開すると続きからです。' },
        { name: '{{room.staff.actFor}}', body: 'チームを選ぶと、そのチームの手番を代わりに操作できます。終わったら{{room.staff.actForNone}}に戻します。' },
        { name: '{{room.staff.participants}}', body: '人を選んで{{room.members.makeCaptain}}や{{room.members.remove}}ができます。' },
      ],
      rules: [
        '**一時停止中は、代理操作もできません。**先に{{room.staff.resume}}を押してから、代わりに選びます。',
        'キャプテンが切断していても、一時停止せずに代理操作できます。',
        '取り消しは、一時停止中でもできます。',
        'コイントスの後は、両チームの確認を待っています。反応がなければ、代理操作で代わりに確認できます。',
      ],
      example: 'キャプテンの回線が落ちた：{{room.staff.actFor}}でチームを選ぶ → 本人に聞いたキラーを選んで確定 → {{room.staff.actForNone}}に戻す。',
      see: ['live-fix', 'trouble'],
    },
    'live-fix': {
      where: '取り消しは画面の一番下。スタッフのやり直しと中止は{{room.staff.title}}',
      what: '間違いを直す3つの方法です。影響の小さい順に並べています。',
      choices: [
        { name: '{{room.undo.staff}}', body: 'チームの操作を、最後のものから1つずつ戻します。セルフ進行では{{room.undo.request}}を押し、相手キャプテンの承認を待ちます。' },
        { name: '{{room.staff.restart}}', body: 'スタッフのみ。すべての選択を捨てて、最初から始めます。「RESTART」と入力して確定します。' },
        { name: '{{room.staff.abandon}}', body: '結果を残さずに終わります。元には戻せません。スタッフは「ABANDON」と入力し、セルフ進行では一方の提案に相手が同意します。' },
      ],
      rules: [
        '取り消しても、コイントス・ランダムバン・公開済みの権利リクエストの**結果は変わりません**。やり直すと、すべて引き直します。',
        '何手も前の間違いは、そこまで1手ずつ戻します。',
        '取り消しは、結果を確定するまでいつでもできます。',
        '中止したルームは、1時間後に閉じます。',
      ],
      example: '2手前のバンが間違い：取り消しを2回行い、正しいキラーから続けます。',
      see: ['live-result', 'trouble'],
    },
    'live-result': {
      where: '全手順が終わった後の画面',
      what: '最後の手順が終わると、確認画面が自動で開きます。確定すると、結果の共有ページができます。',
      rules: [
        '**先にボードや操作を確かめたいときは、{{room.actionModal.peek}}を押します。**確認画面が閉じ、取り消しや修正ができます。{{room.finalize.button}}でまた開けます。',
        '確定するのは、スタッフ進行ならスタッフ、セルフ進行なら両キャプテンです。',
        '**確定すると、誰も変更できません。**',
        'スタッフは確定前に、{{room.staff.override}}でキラーや先キラーを直せます。選べるのは**このドラフトで一度も使われていないキラー**だけです。最後の1体まで使う形式では残りがないので、取り消しで戻ります。',
        '変更後のキラーにマップが2つ以上あるときは、そのセットのマップだけを決め直します。ほかの結果はそのままで、マップが決まると確定できます。',
        '結果は、{{result.image.button}}・{{result.copyText}}・{{result.copyLink}}で共有できます。見る人の登録はいりません。',
        '{{result.newRoom}}で引き継ぐのは**ルールだけ**です。ルームの種類や招待方法は、選び直しになります。',
      ],
      example: '同じ設定で次の対戦をするなら、結果ページからではなく、テンプレートから作ります。',
      see: ['overview-life', 'run-result'],
    },
  },
  orderExample: '11体・各3バン・BO3・交互の流れ（「1v1」テンプレートと同じ）',

  errors: {
    lead: '問題があるときだけ{{editor.sec.issues}}に一覧が出ます。{{editor.issues.show}}を押すと、該当する場所へ移動します。**エラー**があると、ルームの作成もテンプレートの保存もできません。**警告**は、確かめたうえでそのまま進めます。',
    list: [
      { level: 'error', what: '「最後に残ったキラー」の時点で、残りが1体ではない', fix: '残りが多ければ、バンを足すかプールを減らします。少なければその逆です。手順ごとの「残り」を見て調整します。', to: 'simple-math' },
      { level: 'error', what: '決まるセット数と、設定したセット数が違う', fix: '「ピックの数＋最後に残ったキラー」をセット数に合わせます。', to: 'sides-sets' },
      { level: 'error', what: '選べるキラーが残っていない', fix: 'キラーを足すか、手順を減らします。繰り返しの回数も確かめてください。', to: 'custom-repeat' },
      { level: 'error', what: '「権利で決定」の先攻が決まらない', fix: '前の権利リクエストに、そのフェーズを対象にした権利をちょうど1つ用意します。', to: 'custom-rights' },
      { level: 'error', what: '参照するフェーズが後ろにある', fix: '「同じ」「逆」で指定できるのは、前のフェーズだけです。ブロックの順番を直します。', to: 'custom-first' },
      { level: 'error', what: 'ピックしたチームがなく、先キラーを決められない', fix: 'そのセットの先キラーを、コイントスか決まったチームの選択にします。', to: 'sides-rules' },
      { level: 'error', what: 'ルーム名やチーム名が空欄', fix: '入力するか、チーム名を「キャプテンが決める」に変えます。', to: 'room-names' },
      { level: 'warning', what: '追加バンが多い（シンプルで4回を超える）', fix: '時間が問題なければ、そのまま使えます。短くするなら、表示された数までプールを減らします。', to: 'simple-math' },
      { level: 'warning', what: 'フェーズに手順がない', fix: '不要なら削除し、必要なら手順を足します。', to: 'custom-blocks' },
      { level: 'warning', what: '両チームが同じ名前', fix: '見分けがつく名前にします。', to: 'room-names' },
    ],
  },

  powers: [
    { action: '開始', staffed: '自動、またはスタッフ（準備完了を待たずに開始も可）', self: '両者の準備完了で自動' },
    { action: '一時停止・代理操作・やり直し', staffed: 'スタッフ', self: 'できない' },
    { action: '取り消し', staffed: 'スタッフ、または相手キャプテンの承認', self: '相手キャプテンの承認' },
    { action: 'キャプテンの交代', staffed: 'スタッフ、または本人からの譲渡', self: '本人からの譲渡' },
    { action: '参加者を外す', staffed: 'スタッフ', self: 'できない' },
    { action: '招待リンクの再発行', staffed: 'スタッフ（確定まで）', self: '作成者（開始前まで）' },
    { action: '中止', staffed: 'スタッフ', self: '一方の提案に相手が同意' },
    { action: '結果の修正', staffed: 'スタッフ（全手順の後、確定前）', self: 'できない（取り消しで戻す）' },
    { action: '結果の確定', staffed: 'スタッフ', self: '両キャプテン' },
  ],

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

  builder: {
    lead: 'シンプルの数字を動かすと、手順・時間・エラーがその場で変わります。初期値は「Team vs Team」（25体・各5バン・BO3）で、エディターと同じルールエンジンで計算しています。',
    settings: 'ルーム設定',
    settingsHint: 'テンプレートにするときのルーム設定です。用意されたテンプレートと同じで、どちらもセルフ進行です。',
    team: 'チーム戦',
    duel: '1v1',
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
    time: '推定時間',
    timeNote: 'バンとピックを1手20秒として計算。コイントスの確認や待ち時間は含みません。1体になるまで絞るので、操作回数は常に「キラー数−1」です。',
    extra: '追加バン',
    extraValue: (n) => (n < 0 ? `${-n}体不足` : `合計${n}回`),
    formula: (pool, bans, sets, extra) => `キラー${pool}体 ＝ 初期バン${bans} ＋ ${sets}セット分 ＋ 追加バン${extra}`,
    ok: 'エラーはありません。このまま保存できます。',
    manyExtra: 'これは警告なので、このまま使えます。初期値の「Team vs Team」も、ピック後の長い駆け引きを含む形式です。短くしたい場合は**キラー数を減らします**。初期バンを増やしても、ピックの前後の配分が変わるだけで合計は同じです。',
    uneven: (f, s) => `バンの合計が先攻${f}回・後攻${s}回でそろっていません。キラー数を1体増減するとそろいます。`,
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
    templateName: (k, s, p, b) => `${k === 'team' ? 'チーム戦' : '1v1'} BO${s}・${p}体・各${b}バン`,
  },
};

const en: RoomContent = {
  head: {
    pageTitle: 'Room guide',
    title: 'Creating and setting up a room',
    lead: 'How to make a room, and what every setting and control does, in the order of the screens. Each entry makes sense on its own.',
    goals: [
      { to: 'overview', title: 'Understand how it fits together', body: 'Templates, rulesets and rooms' },
      { to: 'create', title: 'Make a room now', body: 'Three short ways, by purpose' },
      { to: 'simple-try', title: 'Try some numbers', body: 'Change killers and bans, and see the steps and time' },
      { to: 'live', title: 'Control a room', body: 'Start, undo, act for a team, finalize' },
    ],
  },
  leads: {
    overview: 'Read this first to know what each screen decides.',
    create: 'Consider them from the top. All three lead to the same kind of room.',
    room: 'Under {{editor.sec.room}} in the editor: the names everyone sees, and who runs the draft.',
    join: 'Under {{editor.sec.options}} in the editor. In an untouched new room it is inside {{editor.advanced}}.',
    pool: 'Under {{editor.sec.pool}} in the editor. Part of the ruleset.',
    simple: 'The settings under {{editor.sec.sequence}} with {{editor.seq.simple}}. They cover the usual format that begins with one coin toss.',
    custom: 'The settings under {{editor.sec.sequence}} with {{editor.seq.custom}}. Build any order you like.',
    sides: 'Under {{editor.sec.sets}} in the editor.',
    timer: 'Under {{editor.sec.timer}} in the editor.',
    check: 'How to read {{editor.sec.preview}} and {{editor.sec.issues}} near the end of the editor.',
    save: 'How to use a setup again, and how to give it to others.',
    live: 'What you can do once the room exists. It depends on the [[room-type]].',
  },
  labels: { where: 'Where', rules: 'How it behaves', example: 'Example', action: 'Action', staffed: 'Staffed', self: 'Self-service' },

  model: {
    lead: 'There are two groups of settings: **who joins and how** (the room settings), and **what is chosen in which order** (the ruleset). A template saves both together.',
    template: { name: 'Template', body: 'A mold for making the same kind of room again and again' },
    config: { name: 'Room settings', body: 'Room type, names, invitations, team size, start and reconnect time' },
    ruleset: { name: 'Ruleset', body: 'The draft itself' },
    inRuleset: [
      { to: 'pool', name: 'Pool', body: 'Killers and their maps' },
      { to: 'simple', name: 'Sequence', body: 'The order of bans and picks' },
      { to: 'sides', name: 'Sets and sides', body: 'How many sets are played' },
      { to: 'timer', name: 'Timer', body: 'The pace of each action' },
    ],
    copy: 'Copied on creation',
    room: { name: 'Room', body: 'Where people meet. One room holds one draft' },
    result: { name: 'Result', body: 'What was finalized: a page to share that never changes' },
    points: [
      'A room keeps a **copy** of the settings from the moment it was created. Changing the template later does not change existing rooms.',
      'It works the other way too: changing the rules in a room does not change its template.',
      'You do not need a template. For a single draft, build the room directly ([[create-direct]]).',
    ],
  },
  life: {
    head: ['What', 'Kept for', 'Counted from'],
    rows: [
      ['A room that has not started', '24 hours', 'its creation'],
      ['A room with a draft in progress', '24 hours', 'the last action'],
      ['A finalized room', '7 days', 'the moment it was finalized'],
      ['An abandoned room', '1 hour', 'the moment it was abandoned'],
      ['A result page', '30 days', 'the end of the draft'],
      ['A template saved on the server', '30 days', 'the last time it was opened or changed'],
      ['A ruleset or pool saved on the server', '7 days', 'the last time it was opened or changed'],
      ['Anything saved in this browser', 'No limit', 'but lost if you clear the site’s data'],
    ],
    note: 'To keep a setup for longer, use [[save-json]]. To keep a result for longer, save it as an image or text.',
  },

  ways: {
    'create-template': {
      when: 'A standard format is fine and you want to start now.',
      steps: [
        'On the home page, press {{home.new.create}} on “1v1” or “Team vs Team”.',
        'After a quick human check the room is created by itself.',
        'Send the invitation to your opponent, and join through a participant’s link yourself.',
      ],
      action: 'Open the home page',
      see: ['live-invite', 'live-lobby'],
    },
    'create-custom': {
      when: 'You will play with the same setup many times.',
      steps: [
        'On the home page, press {{home.tpl.fork}} on the closest template. A copy opens, so the original stays as it is.',
        'Change the killers, the sequence, the room type and so on, and check the flow in {{editor.sec.preview}}.',
        'Press {{home.tpl.save}} and choose a name and where to save.',
        'It is now under {{home.savedTitle}} on the home page. Press {{home.new.create}} there for each match.',
      ],
      action: 'Open a copy of the 1v1',
      see: ['save-units', 'save-places'],
    },
    'create-direct': {
      when: 'You need a setup only once, or want to try some rules.',
      steps: [
        'On the home page, press {{home.customRoom}}.',
        'Enter the {{editor.room.roomTitle}} and both team names. Nothing else is required.',
        'Open {{editor.advanced}} to change the rules. Left alone, you get every killer, 3 bans each and 2 sets.',
        'Press {{home.new.create}} at the bottom.',
      ],
      action: 'Build a custom room',
      see: ['room-names', 'simple-settings'],
    },
  },

  specs: {
    'room-type': {
      where: '{{editor.sec.room}} → {{editor.room.mode}}',
      what: 'Decides whether staff help run the draft or the players run it alone.',
      choices: [
        { name: '{{editor.room.staffed}}', body: 'The creator’s link is a **staff link**. It can start, pause, undo, act for a team, finalize the result and more.' },
        { name: '{{editor.room.selfService}}', body: 'The creator’s link is a **setup link**. It can change settings and invite until the start, and only watch afterwards. Both captains finalize the result.' },
      ],
      rules: [
        '**It cannot be changed once the room exists.**',
        'A staffed room does not have to be started by hand. For that, also set [[join-start]] to {{editor.room.startStaff}}.',
        'The two built-in templates are self-service. New rooms and new templates begin as staffed.',
        'There can be up to 4 staff, all with the same powers.',
      ],
      example: 'Self-service for a 1v1 with a friend. Staffed when a third person is there to fix mistakes.',
      see: ['live-powers', 'plan-order'],
    },
    'room-title': {
      where: '{{editor.sec.room}} → {{editor.room.roomTitle}} ({{editor.template.titleText}} in a template)',
      what: 'The name shown on the join page, in the room and on the result page.',
      rules: [
        'Required when you build a room directly, up to 80 characters.',
        'Optional in a template: if blank, rooms are called after the template.',
        '{{editor.template.appendDate}} puts the day of creation at the end.',
      ],
      example: '“Spring Cup” with the date becomes “Spring Cup · 2026-04-05”.',
    },
    'room-names': {
      where: '{{editor.sec.room}} → {{editor.room.sideNames}}',
      what: 'Decides who names the two teams.',
      choices: [
        { name: '{{editor.room.sideNames.fixed}}', body: 'The creator enters both names. Both are required.' },
        { name: '{{editor.room.sideNames.captain}}', body: 'Each captain names their own team in the room before the start. Without a name it shows as “Team 1” or “Team 2”.' },
        { name: '{{editor.room.sideNames.player}}', body: 'For 1v1. The display name of whoever joins is the name of that side.' },
      ],
      rules: [
        '{{editor.room.sideNames.player}} fixes the [[join-size]] at 1.',
        'Player names appear on the result page, in its image and in downloads. With the other choices, display names never appear in shared results.',
        'Two teams with the same name give a warning. You can still create the room.',
        'Team names hold up to 40 characters, display names up to 32.',
      ],
      example: 'Choose {{editor.room.sideNames.captain}} for a template used by different teams each time, so you never have to retype names.',
      see: ['join-size', 'live-lobby'],
    },

    'join-start': {
      where: '{{editor.sec.options}} → {{editor.room.startMode}}',
      what: 'Decides what sets the draft going.',
      choices: [
        { name: '{{editor.room.startAuto}}', body: 'It begins as soon as both captains are ready.' },
        { name: '{{editor.room.startStaff}}', body: 'It waits even when both are ready, until staff press {{room.lobby.start}}.' },
      ],
      rules: [
        '{{editor.room.startStaff}} is only offered when the [[room-type]] is {{editor.room.staffed}}. **A start by hand needs both settings.**',
        'A self-service room always starts automatically.',
        'In a staffed room, staff can start before both are ready with either setting. They are asked to confirm, and the history records it.',
      ],
      example: 'To start on the caster’s cue: staffed, with a staff start. If staff only watch over the draft: staffed, with an automatic start.',
      see: ['live-lobby'],
    },
    'join-invite': {
      where: '{{editor.sec.options}} → {{editor.room.joinMode}}',
      what: 'The kind of link you hand out.',
      choices: [
        { name: '{{editor.room.joinPerTeam}}', body: 'You get two links. Whoever opens one joins that team. In a 1v1 the sides are settled in advance.' },
        { name: '{{editor.room.joinOpen}}', body: 'You get one link, and people choose their team. With {{editor.room.sideNames.player}}, the first two to join take the seats.' },
      ],
      rules: [
        'With a shared link, a team can be chosen **only before the start**. Later arrivals can only watch, and with player names they cannot join at all.',
        'With one link per team, people can join their team even during the draft.',
        'Changing this in a room before the start makes new links. The old ones stop working.',
        'There is no link for spectators.',
      ],
      example: 'If Team 1 must be the higher seed, you need one link per team. With a shared link, people choose for themselves.',
      see: ['live-invite', 'custom-first'],
    },
    'join-size': {
      where: '{{editor.sec.options}} → {{editor.room.teamSize}}',
      what: 'The most people one team may have.',
      choices: [
        { name: '{{editor.room.teamSizeOff}}', body: 'People can join up to the room’s limit of 16 across both teams.' },
        { name: '{{editor.room.teamSizeOn}}', body: 'From 1 to 16. Nobody can join a full team.' },
      ],
      rules: [
        'The limit counts only when someone joins. Lowering it later removes nobody.',
        '**With 1, whoever joins becomes captain automatically.** There is no {{room.claim}} to press.',
        'If the only member of such a team stays disconnected past the [[join-grace]], someone else with a working invitation can take the seat.',
        'Up to 4 staff come on top of the 16.',
      ],
      example: '6 for a team of five with one substitute. 1 for a 1v1.',
      see: ['join-grace'],
    },
    'join-grace': {
      where: '{{editor.sec.options}} → {{editor.room.grace}}',
      what: 'How many seconds after a captain disconnects before a teammate may take over.',
      rules: [
        'From 15 to 300 seconds, 60 to begin with.',
        'If the captain whose turn it is disconnects, the timer stops by itself.',
        'A captain who returns in time simply carries on. After that, a teammate can press {{room.claim}}. Nobody is replaced automatically.',
        'A team without a captain does not have to wait at all.',
        'Staff can change the captain without waiting.',
      ],
      example: '90 to 120 seconds if someone has an unstable connection. 30 to keep things moving.',
      see: ['live-staff', 'timer-zero'],
    },

    'pool-killers': {
      where: '{{editor.sec.pool}}',
      what: 'The killers that can be banned or picked in this draft. Both teams share them.',
      rules: [
        'Each killer can be used once. Banned or picked, it is gone from the list.',
        'The sequence decides how many you need. Too few is an error, and so is anything other than one killer at “Last remaining killer”.',
        'You can search in English or Japanese, and by alias.',
        'A pool can be saved by itself and used with other rules.',
        'Separate pools per team and using a killer twice are not possible.',
      ],
      example: 'Simple with 3 bans each and 3 sets needs at least 9 killers (6 bans + 3 sets). With 11, each team gets 1 extra ban.',
      see: ['simple-math', 'pool-maps', 'design-pool'],
    },
    'pool-maps': {
      where: '{{editor.sec.pool}} → {{editor.maps.title}}',
      what: 'Gives each killer any number of maps to be played on. Optional.',
      rules: [
        'With none, the set has no map. With one, the set gets it by itself. With two or more, the teams settle on one in the [[pool-map-draft]].',
        'The map appears on the set and in the result.',
        'Several killers can share a map.',
        'Maps of killers you took out of the pool do not go into the room.',
        'A killer can have each map only once.',
      ],
      example: 'Give The Trapper “Coal Tower 1”, and the set that gets The Trapper shows “Coal Tower 1”.',
      see: ['pool-map-draft'],
    },
    'pool-map-draft': {
      where: '{{editor.sec.maps}}',
      what: 'Settles on one map for each set whose killer has two or more. Without such killers nothing happens.',
      choices: [
        { name: '{{editor.mapDraft.afterPick}}', body: 'The set’s map is settled as soon as its killer is, before the draft goes on. The last killer left works the same, as it counts as one team’s pick.' },
        { name: '{{editor.mapDraft.afterKillers}}', body: 'All killer steps come first, then the maps in set order, then the starting sides.' },
      ],
      rules: [
        'There is one rule for each number of maps. Only the numbers killers in the pool really have are listed, and the list follows changes to the killers and their maps.',
        '**Once a killer is settled, the rule for its number of maps applies by itself.** None means no map, and one is used automatically. For two or more, choose “{{editor.mapRule.picker}}”, “{{editor.mapRule.opponent}}” or “{{editor.mapRule.veto}}”. Unless you change it, the picking team picks.',
        'Press the number of killers next to a number of maps to see which ones they are.',
        'For “{{editor.mapRule.veto}}”, set who bans first, how many bans there are in total, and who picks at the end. There can be at most one ban fewer than there are maps.',
        '**As soon as one map is left, it is used.** With the most bans allowed, there is no final pick to set.',
        'Older rules with one map rule per set are converted when opened in the editor. If the sets had different rules, set 1’s is used and a warning is shown.',
        'Bans count for their own set only, and sets may use the same map.',
        'It needs a picking team, so it cannot be combined with a last killer that is credited to no team.',
      ],
      example: 'For 2 maps, the picking team picks. For 4 maps, the teams ban 2 in turn starting with the opponent, and the picking team picks from the 2 left.',
      see: ['pool-maps', 'live-fix'],
    },

    'simple-settings': {
      where: '{{editor.sec.sequence}} → {{editor.seq.simple}}',
      what: 'Builds the sequence from two numbers and an order. It begins with one coin toss, and the winner is First.',
      choices: [
        { name: '{{editor.simple.bans}}', body: 'Bans each team makes before the picks.' },
        { name: '{{editor.simple.sets}}', body: '1 to 15. With an even number every set is picked. With an odd number the last set uses the last killer left.' },
        { name: '{{editor.simple.order}}', body: '{{editor.simple.alternating}} or {{editor.simple.snake}}: see [[simple-order]].' },
      ],
      rules: [
        'It runs: bans, picks, extra bans, last killer left. Only an odd number of sets has the last two.',
        'With an even number, some killers go unused. That is not an error.',
        'Switching between {{editor.seq.simple}} and {{editor.seq.custom}} keeps what you had in each.',
        '{{editor.seq.toCustom}} copies this sequence into Custom, and replaces any sequence you had there.',
      ],
      example: 'It starts with 3 bans each and 2 sets: 6 bans and 2 picks.',
      see: ['simple-math', 'custom-blocks'],
    },
    'simple-math': {
      where: '{{editor.sec.sequence}} → the notes under {{editor.seq.simple}}',
      what: 'With an odd number of sets, extra bans go on until one killer is left. The size of the pool decides how many.',
      rules: [
        '**Extra bans = killers − (bans per team × 2) − sets**',
        'At 0, the last killer is settled right after the picks.',
        'Below 0 is an error. Add that many killers, or make fewer bans.',
        'Above 4 gives a warning, but you can use it as it is.',
        'An odd number gives one team an extra turn to ban: First with {{editor.simple.alternating}}, but with {{editor.simple.snake}} it can be Second, depending on the bans and sets. One killer more or fewer evens it out.',
        'With an odd number of sets there are always **killers − 1** choices to make. Changing the bans does not change the length.',
      ],
      example: '11 killers, 3 bans each, 3 sets: 11 − 6 − 3 = 2 extra bans (1 each), 10 choices. 25 killers, 5 bans each, 3 sets: 12 extra bans, 24 choices.',
      see: ['simple-try', 'design-pool'],
    },
    'simple-order': {
      where: '{{editor.sec.sequence}} → {{editor.simple.order}}',
      what: 'Decides in which order First and Second act.',
      choices: [
        { name: '{{editor.simple.alternating}}', body: 'F S F S… one action at a time.' },
        { name: '{{editor.simple.snake}}', body: 'F S S F F S S F… turning back after every two.' },
      ],
      rules: [
        'The order **runs on without a break** from the bans into the picks and extra bans. It does not go back to First for the picks.',
        'So with snake and an odd number of bans per team, **Second picks first**.',
        'To change who is First between bans and picks, use separate phases in Custom.',
      ],
      example: 'Snake with 3 bans each: the bans are F S S F F S, and the picks go on with S F. With 4 bans each the picks are F S.',
      see: ['custom-first', 'design-order'],
    },

    'custom-blocks': {
      where: '{{editor.sec.sequence}} → {{editor.seq.custom}}',
      what: 'You line up blocks, and they run from top to bottom. There are two kinds.',
      choices: [
        { name: '{{editor.block.phase}}', body: 'A stretch with one First and one Second team. It holds the bans and picks.' },
        { name: '{{editor.block.rights}}', body: 'Both teams privately ask for a right in a later phase.' },
      ],
      rules: [
        'Start a new phase **where First should be decided again** or **where the timer should change**. Otherwise one phase is enough.',
        'Blocks can be named, moved and duplicated.',
        'Each phase has its own {{editor.phase.timer}}: the default, none, or a time of its own.',
        'The limits are 30 blocks, 120 steps in a phase and 200 steps in all, counting repeats.',
        'Picks plus the last remaining killer must equal the {{editor.seq.setCount}}.',
      ],
      example: 'The quick way: build something close in Simple, copy it with {{editor.seq.toCustom}}, and change it there.',
      see: ['custom-first', 'custom-steps', 'recipes-list'],
    },
    'custom-first': {
      where: '{{editor.seq.custom}} → {{editor.phase.first}} of a phase',
      what: 'How First is decided in that phase. Every phase has its own choice.',
      choices: [
        { name: '{{editor.first.team}}', body: 'Always Team 1, or always Team 2.' },
        { name: '{{editor.first.toss}}', body: 'The winner is First.' },
        { name: '{{editor.first.choice}}', body: 'A given team, or the winner of a coin toss, chooses who is First.' },
        { name: '{{editor.first.right}}', body: 'An earlier rights request decides.' },
        { name: '{{editor.first.samePhase}}', body: 'The same First as in an earlier phase.' },
        { name: '{{editor.first.oppositePhase}}', body: 'The Second of an earlier phase is First here.' },
      ],
      rules: [
        '“Same as” and “opposite of” can only point to **an earlier phase**. If you move that phase below, you get an error.',
        '{{editor.first.right}} needs exactly one right, in an earlier request, for this phase.',
        'If it matters who is Team 1, set [[join-invite]] to {{editor.room.joinPerTeam}}.',
      ],
      example: 'To let whoever banned second pick first: put bans and picks in two phases, and make the second one the opposite of the first.',
      see: ['custom-rights', 'design-first'],
    },
    'custom-steps': {
      where: '{{editor.seq.custom}} → the steps of a phase',
      what: 'What happens inside a phase, one after the other.',
      choices: [
        { name: '{{editor.step.ban}}', body: 'First or Second removes a killer.' },
        { name: '{{editor.step.pick}}', body: 'First or Second chooses a killer, which fills the next free set.' },
        { name: '{{editor.step.randomBan}}', body: 'Removes a random killer. It counts as neither team’s ban.' },
        { name: '{{editor.step.lastKiller}}', body: 'The one killer left fills the next free set.' },
      ],
      rules: [
        '{{editor.step.lastKiller}} is an error unless **exactly one killer is left**.',
        'It also has {{editor.step.credit}}: the team that banned last, the other team, or no team. This matters for starting sides.',
        '“Team that banned last” needs an earlier ban by a team. Random bans do not count.',
        'Type “FSSF” next to {{editor.pattern.label}} to add several at once.',
        'Everything is public and one at a time. Simultaneous or hidden bans and picks are not possible.',
      ],
      example: 'Best of 3 with 11 killers: bans F S F S F S, picks F S, bans F S, then the last remaining killer.',
      see: ['sides-rules', 'custom-repeat'],
    },
    'custom-repeat': {
      where: '{{editor.seq.custom}} → {{editor.repeat.label}} of a phase',
      what: 'Runs all the steps of a phase several times.',
      choices: [
        { name: '{{editor.repeat.same}}', body: 'Every round has the same order.' },
        { name: '{{editor.repeat.swap}}', body: 'First and Second trade places in rounds 2, 4 and so on.' },
      ],
      rules: [
        'From 1 to 50 rounds. Repeated steps count toward the step limits.',
        'First is decided **only once, before round 1**. For a coin toss every time, use separate phases.',
      ],
      example: 'One ban each (F S), 3 rounds with swapping: F S, S F, F S.',
    },
    'custom-rights': {
      where: '{{editor.seq.custom}} → {{editor.seq.addRights}}',
      what: 'You offer two rights, and both teams privately ask for one. The requests are revealed together.',
      choices: [
        { name: '{{editor.right.chooseFirst}}', body: 'Choose who is First in the given phase.' },
        { name: '{{editor.right.goFirst}}', body: 'Be First in the given phase.' },
        { name: '{{editor.right.goSecond}}', body: 'Be Second in the given phase.' },
      ],
      rules: [
        'If the teams ask for different rights, both get theirs.',
        'If they ask for the same one, {{editor.rights.clash}} decides: a coin toss, a priority team, or asking once more (then a coin toss). The other team gets the remaining right.',
        'The two rights must be for **two different, later phases**, whose First is {{editor.first.right}}.',
        'Neither staff nor the opponent can see a request before the reveal.',
      ],
      example: 'Right 1: decide the ban order. Right 2: pick second. One team can act early while the other waits and reacts.',
      see: ['custom-first', 'recipes-list'],
    },

    'sides-sets': {
      where: '{{editor.simple.sets}} in Simple, {{editor.seq.setCount}} in Custom',
      what: 'How many sets are played. Picks fill set 1, 2, 3 and so on in order.',
      rules: [
        'From 1 to 15. Enter **the most sets that can be played**: 3 for a best of 3, 5 for a best of 5.',
        'Every set gets its killer before play begins. If a 2–0 makes set 3 unnecessary, nothing is lost.',
        'The result of one set cannot change the steps of the next.',
        'Wins and scores are not recorded.',
      ],
      example: 'Simple, best of 3: set 1 is the first pick, set 2 the other team’s pick, and set 3 the last killer left.',
      see: ['recipes-limits', 'plan-tool'],
    },
    'sides-rules': {
      where: '{{editor.sec.sets}} → {{editor.sets.draftSides}}',
      what: 'The starting side is the team that plays killer first in a set. To settle it in the draft, turn this on and choose for each set.',
      choices: [
        { name: '{{editor.side.picker}}', body: 'The team that picked the set’s killer.' },
        { name: '{{editor.side.opponent}}', body: 'The other team.' },
        { name: '{{editor.side.toss}}', body: 'Tossed after all the steps.' },
        { name: 'A team chooses', body: 'The picking team, its opponent, Team 1 or Team 2 chooses after all the steps.' },
        { name: '{{editor.side.none}}', body: 'Settle this set outside the room.' },
      ],
      rules: [
        'When it is off, starting sides appear nowhere. It is off in both built-in templates.',
        'The last killer left counts by default as **a pick of the team that banned last**.',
        'A set that counts as nobody’s pick cannot use the picking team or its opponent. Use a coin toss or a given team’s choice.',
        '{{editor.sets.applyFirst}} copies the rule of set 1 to the others.',
      ],
      example: 'The picking team starts in sets 1 and 2, and a coin toss decides the decider, set 3.',
      see: ['custom-steps'],
    },

    'timer-default': {
      where: '{{editor.sec.timer}}, and {{editor.phase.timer}} of a phase in Custom',
      what: 'A countdown for each action. It begins again with every turn.',
      choices: [
        { name: '{{editor.timer.off}}', body: 'Shows no time. This is how it begins.' },
        { name: '{{editor.timer.on}}', body: '5 to 3600 seconds, 30 when you turn it on.' },
      ],
      rules: [
        'In Custom, each phase can use the default, none, or a time of its own.',
        'It covers bans and picks, and also choosing who is First and asking for a right.',
        'It does not run while both teams confirm a coin toss.',
      ],
      example: '60 seconds by default, and 30 for the phase with the bans.',
      see: ['design-timer', 'custom-blocks'],
    },
    'timer-zero': {
      where: 'At the top of the room',
      what: 'The timer is a guide. At zero it warns, but it **never skips a turn or chooses for anyone**. The turn goes on.',
      rules: [
        'It stops by itself when the captain whose turn it is disconnects, and goes on when they return or are replaced.',
        'Staff stop it with {{room.staff.pause}} and let it go on with {{room.staff.resume}}.',
        'What happens after zero is up to the players or the staff.',
      ],
      example: 'If staff should choose when time runs out, use a staffed room and act for the team.',
      see: ['live-staff', 'prepare-rules'],
    },

    'check-preview': {
      where: '{{editor.sec.preview}}',
      what: 'Everything that will happen, from first to last, with the number of killers left after each step.',
      choices: [
        { name: '{{editor.pv.sets}}', body: 'Sets that get a killer / sets you set. The two should match.' },
        { name: '{{editor.pv.left}}', body: '0 if the draft ends with the last remaining killer. If it ends with picks, this is what goes unused.' },
        { name: '{{editor.pv.items}}', body: 'Read them from the top: is it the right team, in the right order?' },
      ],
      rules: [
        'Where a coin toss decides, you see First and Second instead of team names.',
        '**Killers left unused are not flagged.** Check here that the number is what you meant.',
        'It is worth counting whether both teams have the same number of bans.',
      ],
      example: '15 killers, 3 bans each, 2 sets: 2 / 2 sets, and 7 left. That is as intended.',
      see: ['check-errors', 'prepare-rehearsal'],
    },

    'save-units': {
      where: '{{home.tpl.save}} in the template editor, {{editor.toolbar.ruleset}} in the room editor, and {{editor.sec.pool}}',
      what: 'Choose by what you want to use again. When in doubt, save a template.',
      choices: [
        { name: '{{saved.kind.template}}', body: 'All room settings and the ruleset. One button makes the same room again.' },
        { name: '{{saved.kind.ruleset}}', body: 'The pool, sequence, sets, starting sides and timer. Room type and invitations are **not included**.' },
        { name: '{{saved.kind.pool}}', body: 'Only the killers and their maps.' },
      ],
      rules: [
        'A template cannot be saved while it has errors. Warnings do not stop you.',
        'Unsaved work stays **until you close this tab**, separately for each template, so nothing gets mixed up.',
        'Changing something you saved never changes existing rooms.',
      ],
      example: 'If only the killers change each season, save pools separately and load them into your template.',
      see: ['save-places', 'overview-model'],
    },
    'save-places': {
      where: '{{saved.where}} when you save',
      what: 'Choose by whether you alone use it here, or also on other devices and with other people.',
      choices: [
        { name: '{{saved.where.local}}', body: 'Stays in this browser on this device. Lost if you clear the site’s data.' },
        { name: '{{saved.where.server}}', body: 'You get two links. The {{saved.manageLink}} can edit and delete; the {{saved.copyLink}} can only use it.' },
      ],
      rules: [
        'Give others the {{saved.copyLink}}. They can create rooms and save their own copy, but not change yours.',
        'Anyone with the {{saved.manageLink}} can change and delete it. If you lose it, you can no longer edit.',
        'The server keeps templates for 30 days, and rulesets and pools for 7 days, after they were last opened or changed.',
        'Creating a room from a template always uses the latest version on the server.',
      ],
      example: 'The management link for your fellow staff, the copy link for teams that want to practice.',
      see: ['overview-life', 'save-json'],
    },
    'save-json': {
      where: '{{editor.export}} and {{editor.import}} in the editor, {{home.import}} on the home page',
      what: 'Turns a setup into a file you can keep or hand on. It never expires.',
      rules: [
        'The home page reads templates, rulesets and pools.',
        'Importing a template while you build a new room replaces the room settings and the rules. **In a room that has not started, only the rules** change.',
        'Importing a pool without maps keeps the maps you have.',
        'You can undo an import right afterwards.',
        'The home page refuses a template with errors. Import it in a new template and fix it there.',
        'A ruleset file holds no room type or invitations. To hand on everything, export a template.',
      ],
      example: 'After an event, export the template: it will still be there next time.',
      see: ['save-units'],
    },

    'live-invite': {
      where: '{{room.links.title}} in the room',
      what: 'People open the link and enter a display name. No sign-up is needed.',
      rules: [
        '**To play yourself, join through a participant’s link.** The staff or setup link does not make you a player.',
        'A browser has one role per room. If you open another link and choose {{room.join.asNew}}, that browser’s role is replaced, and your earlier self stays on the list as disconnected.',
        'To try being staff and player at once, use another browser or a private window.',
        'If you are disconnected, open the room in the same browser again and you are back in your role.',
        '{{room.links.regenerate}} stops the old link. People who joined stay: use {{room.members.remove}} if you need to.',
        'Staff can replace links until the result is final; the creator of a self-service room only before the start.',
      ],
      example: '{{room.members.remove}} can also replace the link that person used. Leave that on if they should not come back.',
      see: ['join-invite', 'run-invite'],
    },
    'live-lobby': {
      where: 'The room before the start',
      what: 'Each team needs a captain, and both captains mark their team as ready.',
      rules: [
        'One person per team presses {{room.claim}}, then {{room.lobby.readyOff}}.',
        '**In a team limited to one member, that member is captain automatically** and only has to be ready. Merely being the only one there so far is not enough.',
        'With an automatic start, the draft begins as soon as both are ready. With a staff start, it waits for {{room.lobby.start}}.',
        'Rules and room settings can be changed with {{room.lobby.editRules}} only before the start. Saving **clears both ready marks**.',
        'A change of captain clears the ready mark too. Renaming a team does not.',
      ],
      example: 'If a team is suddenly not ready, someone saved the rules or the captain changed. Ask them to press ready again.',
      see: ['join-start', 'room-names'],
    },
    'live-powers': {
      where: 'Everywhere in the room',
      what: 'Who can do what in each type of room.',
      rules: [
        'Everything staff do is recorded in the history.',
        'Only teammates see the killer a captain is considering. Staff and the opponent do not.',
        'Members who are not captain can watch but not ban or pick.',
        'If a control is missing, the room is self-service or you joined through a participant’s link.',
      ],
      see: ['room-type', 'run-staff'],
    },
    'live-staff': {
      where: '{{room.staff.title}} (staffed rooms only)',
      what: 'For stopping the draft, choosing for someone, and changing captains.',
      choices: [
        { name: '{{room.staff.pause}} / {{room.staff.resume}}', body: 'Stops the timer and every turn, then carries on from there.' },
        { name: '{{room.staff.actFor}}', body: 'Choose a team and take its turns. Set it back to {{room.staff.actForNone}} when you are done.' },
        { name: '{{room.staff.participants}}', body: 'Choose a person, then {{room.members.makeCaptain}} or {{room.members.remove}}.' },
      ],
      rules: [
        '**While paused, you cannot act for a team either.** Press {{room.staff.resume}} first, then choose for them.',
        'You can act for a disconnected captain without pausing.',
        'Undo works while paused.',
        'After a coin toss the draft waits for both teams to confirm. If one does not respond, act for it and confirm.',
      ],
      example: 'A captain drops out: choose their team under {{room.staff.actFor}}, confirm the killer they tell you, then go back to {{room.staff.actForNone}}.',
      see: ['live-fix', 'trouble'],
    },
    'live-fix': {
      where: 'Undo is at the very bottom of the screen. Staff restart and abandon from {{room.staff.title}}',
      what: 'Three ways to put something right, from the smallest to the largest.',
      choices: [
        { name: '{{room.undo.staff}}', body: 'Takes back the last action of a team, one at a time. In a self-service room, press {{room.undo.request}} and wait for the other captain’s approval.' },
        { name: '{{room.staff.restart}}', body: 'Staff only. Discards every choice and starts from the beginning. Type “RESTART” to confirm.' },
        { name: '{{room.staff.abandon}}', body: 'Ends without a result, for good. Staff type “ABANDON”. In a self-service room one captain asks and the other agrees.' },
      ],
      rules: [
        'An undo **keeps the results** of coin tosses, random bans and revealed rights. A restart draws them all again.',
        'To fix something several steps back, undo one step at a time until you are there.',
        'You can undo at any time until the result is final.',
        'An abandoned room closes 1 hour later.',
      ],
      example: 'The ban two steps back was wrong: undo twice, and go on from the right killer.',
      see: ['live-result', 'trouble'],
    },
    'live-result': {
      where: 'After the last step',
      what: 'After the last step a confirmation opens by itself. Once you finalize, there is a result page to share.',
      rules: [
        '**To look at the board or use the controls first, press {{room.actionModal.peek}}.** The confirmation closes, and you can undo or correct. {{room.finalize.button}} brings it back.',
        'Staff finalize in a staffed room, both captains in a self-service one.',
        '**Once finalized, nobody can change it.**',
        'Before that, staff can correct a killer or starting side with {{room.staff.override}}. You can only choose **a killer this draft never used**. If the draft ran down to the last killer there is none, so undo instead.',
        'If the new killer has two or more maps, only that set’s map is drafted again. Everything else stays, and the result can be confirmed once the map is settled.',
        'Share the result with {{result.image.button}}, {{result.copyText}} or {{result.copyLink}}. Viewers need no sign-up.',
        '{{result.newRoom}} carries over **only the rules**. You choose the room type and invitations again.',
      ],
      example: 'For another match with the same setup, create it from the template, not from the result page.',
      see: ['overview-life', 'run-result'],
    },
  },
  orderExample: '11 killers, 3 bans each, best of 3, alternating (the same as the “1v1” template)',

  errors: {
    lead: '{{editor.sec.issues}} appears only when there is something to fix. {{editor.issues.show}} takes you to the place. With an **error** you can neither create a room nor save a template. A **warning** only asks you to check.',
    list: [
      { level: 'error', what: 'More or fewer than one killer is left at “Last remaining killer”', fix: 'Too many: add bans or shrink the pool. Too few: do the opposite. The number left is shown next to every step.', to: 'simple-math' },
      { level: 'error', what: 'The steps fill a different number of sets than you set', fix: 'Picks plus the last remaining killer must equal the number of sets.', to: 'sides-sets' },
      { level: 'error', what: 'No killer is left for a step', fix: 'Add killers or remove steps. Check the number of repeats too.', to: 'custom-repeat' },
      { level: 'error', what: 'First is “Decided by a right”, but no right decides it', fix: 'An earlier rights request must have exactly one right for that phase.', to: 'custom-rights' },
      { level: 'error', what: 'The phase referred to comes later', fix: '“Same as” and “opposite of” only work with an earlier phase. Reorder the blocks.', to: 'custom-first' },
      { level: 'error', what: 'No picking team to decide the starting side', fix: 'Use a coin toss or a given team’s choice for that set.', to: 'sides-rules' },
      { level: 'error', what: 'The room title or a team name is blank', fix: 'Enter it, or let the captains name the teams.', to: 'room-names' },
      { level: 'warning', what: 'Many extra bans (more than 4 in Simple)', fix: 'Fine if you have the time. To shorten the draft, reduce the pool to the number shown.', to: 'simple-math' },
      { level: 'warning', what: 'A phase has no steps', fix: 'Remove it, or add its steps.', to: 'custom-blocks' },
      { level: 'warning', what: 'Both teams have the same name', fix: 'Choose names people can tell apart.', to: 'room-names' },
    ],
  },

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

  builder: {
    lead: 'Change the numbers of Simple and watch the steps, time and errors follow. It starts from “Team vs Team” (25 killers, 5 bans each, best of 3) and uses the same rules engine as the editor.',
    settings: 'Room settings',
    settingsHint: 'What the template gets besides the rules: the same as the built-in templates, both self-service.',
    team: 'Teams',
    duel: '1v1',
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
    time: 'Estimated time',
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
    templateName: (k, s, p, b) => `${k === 'team' ? 'Team match' : '1v1'} BO${s}, ${p} killers, ${b} bans each`,
  },
};

export const ROOM_CONTENT: Record<Lang, RoomContent> = { en, ja };
