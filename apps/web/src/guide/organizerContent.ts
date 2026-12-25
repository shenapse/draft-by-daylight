// The text of the organizer guide (/guide/organizer): choosing rules for an event, preparing it and
// running the day. What a setting or control does is explained in roomContent.ts; this links there.
// Loaded with the page only. The marks allowed in the text are those of guide/Rich.tsx.
import type { EventExampleId, Lang, RuleExampleId } from '@pb/core';
import type { GuideAnchor, OrganizerChapterId, OrganizerPartId } from './anchors';
import type { GuideHead } from './layout';

type ExamplePartId = Extract<OrganizerPartId, `example-${string}`>;
type DesignPartId = Exclude<Extract<OrganizerPartId, `design-${string}`>, 'design-presets'>;
export type RunPartId = Exclude<Extract<OrganizerPartId, `run-${string}`>, 'run-staff'>;

export interface EventText {
  id: EventExampleId;
  part: ExamplePartId;
  /** One line in the list to choose from. */
  fits: string;
  template: string;
  assumes: string;
  /** Who does what, in order: the draft in words. */
  flow: string;
  why: string[];
  watch: string[];
  changes: { want: string; how: string; effect: string }[];
  see: GuideAnchor[];
}

interface Topic {
  id: DesignPartId;
  options: { name: string; good: string; bad: string }[];
  pick: string;
  why: string;
  see: GuideAnchor[];
}

export interface OrganizerContent {
  head: GuideHead;
  leads: Record<OrganizerChapterId, string>;
  plan: {
    head: [string, string, string];
    rows: [string, string, string][];
    note: string;
    order: string[];
  };
  examples: {
    labels: {
      assumes: string;
      room: string;
      rules: string;
      flow: string;
      why: string;
      watch: string;
      changes: string;
      changeHead: [string, string, string];
      open: string;
      openHint: string;
      time: string;
      choices: string;
      noLimit: string;
      sidesOff: string;
      sidesOn: string;
      sets: (n: number) => string;
      killers: (n: number) => string;
      phaseTimer: (sec: number, rest: number) => string;
    };
    note: string;
    list: EventText[];
  };
  design: {
    presetLead: string;
    presetHead: { use: string; setup: string; actions: string; why: string };
    presets: { kind: 'team' | 'duel'; sets: number; pool: number; bans: number; use: string; why: string }[];
    presetSetup: (sets: number, pool: number, bans: number) => string;
    presetTemplateName: (kind: 'team' | 'duel', sets: number, pool: number, bans: number) => string;
    presetNote: string;
    tryIt: string;
    good: string;
    bad: string;
    recommended: string;
    topics: Topic[];
  };
  recipes: {
    lead: string;
    examples: Record<RuleExampleId, { want: string; how: string[]; watch?: string }>;
    open: string;
    openHint: string;
    limitsLead: string;
    limits: { rule: string; instead: string }[];
  };
  prepare: {
    rules: string[];
    rulesSee: GuideAnchor[];
    rehearsal: string[];
    rehearsalNote: string;
    rehearsalSee: GuideAnchor[];
    rolesHead: [string, string, string];
    roles: [string, string, string][];
    rolesNotes: string[];
    rolesSee: GuideAnchor[];
  };
  run: {
    progress: (done: number, all: number) => string;
    clear: string;
    steps: { id: RunPartId; when: string; checks: string[]; note?: string; see: GuideAnchor[] }[];
  };
  trouble: {
    tool: string;
    event: string;
    list: { q: string; tool: string; event: string; see?: GuideAnchor[] }[];
  };
}

const ja: OrganizerContent = {
  head: {
    pageTitle: '大会運営ガイド',
    title: '大会を運営するためのガイド',
    lead: '大会の条件に合う設定を選び、準備して、当日を回すためのガイドです。設定項目そのものの説明は、ルーム作成ガイドにまとめています。',
    goals: [
      { to: 'example', title: '完成した設定を使いたい', body: '条件が近い例を選び、そのままエディターへ' },
      { to: 'recipes', title: '大会規定を再現したい', body: 'やりたいことから設定を探す' },
      { to: 'run', title: '当日の動きを確認したい', body: '準備から次の試合までのチェックリスト' },
      { to: 'trouble', title: '今、困っている', body: '症状から、操作と判断を分けて探す' },
    ],
  },
  leads: {
    plan: 'このツールが受け持つのは、1試合ごとのキラーのバン＆ピックです。それ以外は大会側で決めておきます。',
    example: 'どれもルーム設定とルールが揃った完成品です。条件が最も近いものを選び、必要なところだけ変えてください。',
    design: '数字や方式を自分で決めるときの、長所と短所、迷ったときのおすすめです。',
    recipes: '大会規定にある言い回しから探せます。',
    prepare: '当日の前に済ませておくと、進行中に迷いません。',
    run: '試合ごとに上から確認します。自分のルームに当てはまらない項目は、そのままチェックして構いません。チェックはこのブラウザに残るので、次の試合の前に消してください。',
    trouble: '症状を選ぶと、**ツールでの操作**と、**大会として決めること**を分けて示します。迷ったら、まず両チームに操作を待ってもらいます。スタッフ進行なら、一時停止で確実に止められます。',
  },
  plan: {
    head: ['内容', 'ツールで行う', '別に管理する'],
    rows: [
      ['キラーの選択', 'バン・ピックの順番、残り、結果', '使用キラーの選定理由や告知'],
      ['対戦の進行', '準備完了、開始、一時停止、代理操作', '集合時間、遅刻、棄権、試合の実施'],
      ['勝敗', '—', 'スコア、勝ち抜け、対戦表、順位'],
      ['マップと先キラー', 'キラーごとのマップ、マップのバン・ピック、先キラーの決定', 'マップの選定、ゲーム内の設定'],
      ['時間', '1手ごとの目安と警告', '時間切れの罰則、試合全体の枠'],
      ['連絡', '参加用のリンク', '呼び出し、告知、裁定の連絡'],
      ['記録', '確定した結果のページ（30日）、履歴', '長期の保存、大会全体の集計'],
    ],
    note: '試合をまたぐ情報は引き継がれません。前の試合で使ったキラーを禁止する規定なら、試合ごとにプールを編集します。',
    order: [
      '**1試合に使える時間**を決める。BO数とキラー数の上限がここから決まります。',
      '[[example]]から近いものを選ぶ。',
      '**操作できるスタッフの人数**を数える。置けないならセルフ進行です。スタッフ進行なら、1人が同時に見られる試合数で、開始を自動にするか手動にするかを決めます。結果の確定は、どちらの開始方法でも全ルームでスタッフが行います。',
      '違うところだけを直す。数字は[[design]]、特別な手順は[[recipes]]を見ます。',
      'テンプレートとして保存し、[[prepare-rehearsal]]を1回行う。',
    ],
  },
  examples: {
    labels: {
      assumes: '想定',
      room: 'ルーム設定',
      rules: 'ルール',
      flow: 'ドラフトの流れ',
      why: 'この設定にした理由',
      watch: '注意すること',
      changes: '変えるなら',
      changeHead: ['変えたいこと', '設定', '影響'],
      open: 'この設定をエディターで開く',
      openHint: 'ルーム設定もルールもこのまま、新しいテンプレートとして開きます。保存するまで何も作られません。キラーは一例なので、大会に合わせて選び直してください。',
      time: '目安',
      choices: '操作',
      noLimit: 'なし',
      sidesOff: 'ルームの外で決める',
      sidesOn: 'ドラフトで決める',
      sets: (n) => `BO${n}`,
      killers: (n) => `${n}体`,
      phaseTimer: (a, b) => `初期バンは1手${a}秒、ピックと追加バンは${b}秒`,
    },
    note: '目安の時間は、バンとピックを1手20秒として計算したものです。コイントスの確認、入室、準備は含みません。',
    list: [
      {
        id: 'casualDuel',
        part: 'example-1v1',
        fits: '2人だけで気軽に。スタッフなし',
        template: '1v1交流戦',
        assumes: '友だちや、コミュニティで見つけた相手との1対1。進行役はいません。ホームの「1v1」テンプレートと同じ設定です。',
        flow: '各3バン → 各1ピック（セット1・2） → 追加で各1バン → 残った1体がセット3。',
        why: [
          'セルフ進行なので、2人が準備完了を押すだけで始まり、結果も2人で確定できます。',
          'リンクが1つなので、チャットに貼れば済みます。先に入った2人が対戦します。',
          '人数の上限が1人なので、入った人が自動でキャプテンになり、役割を選ぶ手間がありません。',
          '11体なら追加バンが各1回で済み、初めてでも流れを追えます。',
        ],
        watch: [
          '観戦したい人が先にリンクを開くと、席が埋まります。対戦する2人だけに送ってください。',
          '入力した表示名は、共有される結果にも載ります。',
          '取り消しには相手の承認が必要です。間違えたら、すぐに相手へ伝えます。',
        ],
        changes: [
          { want: '第三者が見守る', how: 'ルームの種類を「スタッフ進行」に', effect: '取り消しや代理操作ができる。結果の確定もスタッフになる' },
          { want: 'もっと短く', how: 'キラーを9体に', effect: '追加バンがなくなり、操作は8回' },
          { want: 'チーム戦にする', how: 'ホームの「Team vs Team」を使う', effect: 'チームごとのリンクになり、キャプテンが操作する' },
        ],
        see: ['room-type', 'join-invite', 'simple-math'],
      },
      {
        id: 'quickDuel',
        part: 'example-quick',
        fits: '1セットで決着。試合数が多い',
        template: '1v1予選 BO1',
        assumes: '参加者が多い1v1大会の予選。1試合1セットで、スタッフは数試合をまとめて見て、終わったルームの結果を確定します。',
        flow: '各3バン → 追加で各1バン → 残った1体で対戦。ピックはありません。',
        why: [
          'バンだけで1体に絞るので、どちらかの得意キラーで決まることがありません。操作は8回です。',
          '開始は自動なので、スタッフを待たずに始まります。スタッフ進行にして、困ったときに介入できるようにしています。',
          'リンクはプレイヤーごとです。誰がどちら側かを先に決められ、共通リンクのように早い者勝ちになりません。',
          '30秒のタイマーが、待っている人にもペースを伝えます。',
        ],
        watch: [
          '**トラブルがなくても、結果の確定は各ルームでスタッフが行います。**プレイヤーだけでは確定できないので、終わったルームを順に開いてください。',
          'リンクは本人確認ではありません。持っている人なら誰でも席に着けるので、本人だけに送り、集合時に表示名を確かめます。',
          '最後のバンは後攻です。残り2体からどちらを残すかを後攻が決めるので、先攻・後攻はコイントスに任せています。',
          'タイマーは警告だけです。時間切れの扱いを規定に書いておきます。',
          '同じ会場の回線から一斉に入ると、参加が一時的に制限されることがあります（1分30回が目安）。時間をずらして案内します。',
        ],
        changes: [
          { want: 'キラーを選ばせたい', how: 'BO3・11体に', effect: '各1ピックが入る。操作は10回になり、対戦も最大3セットに延びる' },
          { want: 'さらに短く', how: '各2バン・7体に', effect: '操作は6回。外せるキラーが減る' },
          { want: 'スタッフを置けない', how: '「セルフ進行」に', effect: '開始後に助けられない。間違いの取り消しも結果の確定も、2人で行う' },
        ],
        see: ['join-start', 'timer-zero', 'design-last'],
      },
      {
        id: 'teamGroups',
        part: 'example-groups',
        fits: '複数の試合が同時。スタッフは少なめ',
        template: 'チーム戦予選 BO3',
        assumes: '5人チームのグループ予選。同じ時間に複数の試合を行い、スタッフ1人が2〜4ルームを見て、終わったルームの結果を確定します。',
        flow: '各5バン → 各1ピック（セット1・2） → 追加で各1バン → 残った1体がセット3。',
        why: [
          '開始は自動です。準備のできた試合から始まり、スタッフの順番待ちが起きません。',
          'スタッフ進行なので、ドラフト中に切断や押し間違いが起きても、スタッフがそのルームに入って直せます。',
          'チームごとのリンクなので、参加者がチームを選び間違えません。遅れて来たメンバーも途中から入れます。',
          '15体なら、各5バンで対策を出しながら、追加バンは各1回で済みます。',
        ],
        watch: [
          '**トラブルがなくても、結果の確定は各ルームでスタッフが行います。**キャプテンだけでは確定できないので、担当するルームの終わりを見逃さないようにします。',
          'ルームは試合の数だけ必要です。作成は1分に10回までなので、開始の直前にまとめて作らないようにします。',
          'ルーム名に組と試合番号を入れてください。スタッフの画面で見分けられます。',
          '人数の上限は5人です。控えやコーチも入れるなら、先に増やします。',
          'スタッフは、同じブラウザの別タブで別々のルームを開けます。',
        ],
        changes: [
          { want: '一斉に始めたい', how: '開始方法を「スタッフが開始」に', effect: '時刻は揃うが、スタッフが全ルームで開始を押す' },
          { want: 'キラーの幅を広げる', how: '25体に', effect: '追加バンが合計12回になり、操作は14回から24回に増える' },
          { want: '1試合を短く', how: '各3バン・11体に', effect: '操作は10回。相手への対策は減る' },
        ],
        see: ['join-start', 'run-staff'],
      },
      {
        id: 'final',
        part: 'example-final',
        fits: '1試合を丁寧に。予選の順位を反映',
        template: '決勝 BO5',
        assumes: '予選の成績が上のチームをチーム1とする決勝戦。スタッフが1試合に付き、先に3勝したチームが優勝です。',
        flow: 'チーム1が先攻・後攻を選ぶ → 各5バン → 各2ピック（セット1〜4） → 追加で各2バン → 残った1体がセット5。先キラーは、セット1〜4がピックしたチーム、セット5だけコイントス。',
        why: [
          '「先攻に固定」ではなく「上位チームが選ぶ」にしています。どちらが有利かを主催者が決めずに、予選の成績に報いられます。',
          '各2ピックで得意キラーを出し合い、決着のセット5だけは両チームのバンで決まります。',
          'セット5の先キラーをコイントスにして、最後にバンしたチームに有利が重ならないようにしています。',
          'スタッフ進行とスタッフ開始の**両方**を設定し、選手紹介や機材の確認が済むまで始まらないようにしています。',
        ],
        watch: [
          '**チーム1のリンクを、必ず予選上位のチームに渡します。**逆にすると、選ぶ権利も逆になります。',
          '相談の時間を見込んで、再接続猶予は90秒、人数は8人にしています。',
          '19体は手順にぴったりの数です。キラーを入れ替えるのは自由ですが、数を変えるとエラーになります。',
        ],
        changes: [
          { want: '順位を反映しない', how: '先攻を「コイントス」に', effect: 'リンクの渡し間違いを気にしなくてよい' },
          { want: '先に選べる有利を抑える', how: 'ピックを「先後後先」に', effect: '後攻が2体続けて選ぶ。最後のバンは後攻のまま' },
          { want: 'BO3に短縮', how: 'ピックを各1回、セット数を3、キラーを17体に', effect: '操作は16回。決着がセット3になるので、先キラーのコイントスもセット3へ移す' },
        ],
        see: ['custom-first', 'sides-rules', 'design-first'],
      },
      {
        id: 'stream',
        part: 'example-stream',
        fits: '実況や視聴者に見せる',
        template: '配信試合 BO3',
        assumes: '配信に載せるチーム戦。実況の合図で始め、視聴者が流れを追えるテンポにします。運営1人と配信担当1人がいます。',
        flow: 'コイントス → 初期バン各4回（1手30秒） → 各1ピック（セット1・2、1手60秒） → 追加で各1バン（1手60秒） → 残った1体がセット3。',
        why: [
          'スタッフ開始なので、実況の準備が整ってから始められます。',
          '初期バンだけを1つ目のフェーズに分けて30秒とし、テンポよく進めます。ピックと追加バンは2つ目のフェーズで、相談と解説のために60秒あります。',
          '交互の順番は、次に誰が動くかが視聴者にも伝わります。',
          '13体・操作12回なら、ドラフトだけで間延びしません。',
        ],
        watch: [
          '観戦専用のリンクはありません。配信用の画面は、スタッフリンクで開きます。**スタッフの全権限が付く**ので、信頼できる人だけに渡し、操作しない約束にします。',
          'スタッフの画面には、確定前に選んでいるキラーが出ません。選手の画面を映すと、作戦が漏れることがあります。',
          '招待リンクの画面を配信に映さないでください。映ったら、すぐに再発行します。',
          '配信に遅延があるときは、選手が配信を見られるかどうかも規定で決めます。',
        ],
        changes: [
          { want: '解説の時間を増やす', how: '2つ目のフェーズのタイマーを90秒に', effect: '最大で4手×30秒ほど延びる。スタッフの一時停止でも補える' },
          { want: '見せ場を増やす', how: 'BO5・17体、ピックを各2回、追加バンを各2回に', effect: '操作は16回。対戦も最大5セットになる' },
          { want: '合図を待たずに始めたい', how: '開始方法を「自動」に', effect: '準備完了がそろうと、実況を待たずに始まる' },
        ],
        see: ['custom-blocks', 'live-staff', 'live-invite'],
      },
    ],
  },

  design: {
    presetLead: '最終セットに「最後に残った1体」を使う、シンプルの構成です。計算のしかたは[[simple-math]]を見てください。',
    presetHead: { use: '用途', setup: '構成', actions: '操作・目安', why: '理由' },
    presets: [
      { kind: 'team', sets: 1, pool: 9, bans: 3, use: '予選を短く', why: '1セットだけなので、バンだけで1体まで絞ります。' },
      { kind: 'duel', sets: 3, pool: 11, bans: 3, use: '1v1・小規模大会', why: '初参加でも流れを覚えやすく、待ち時間も短めです。' },
      { kind: 'team', sets: 3, pool: 15, bans: 5, use: 'チーム戦の標準', why: '各5バンで対策を出しつつ、追加バンを各1回に抑えます。' },
      { kind: 'team', sets: 3, pool: 25, bans: 5, use: '戦略重視のチーム戦', why: 'キラーの幅が広く、ピック後も各6バンの駆け引きがあります。' },
      { kind: 'team', sets: 5, pool: 19, bans: 5, use: '準決勝・決勝', why: '各2ピックで得意キラーを出し合い、追加バンは各2回です。' },
    ],
    presetSetup: (s, p, b) => `BO${s}・${p}体・各${b}バン`,
    presetTemplateName: (k, s, p, b) => `${k === 'team' ? 'チーム戦' : '1v1'} BO${s}・${p}体・各${b}バン`,
    presetNote: 'ここで比べられるのは数字だけです。スタッフや開始方法まで決まった設定が必要なら、[[example]]を使ってください。',
    tryIt: 'エディターで開く',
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
        see: ['pool-killers', 'simple-math'],
      },
      {
        id: 'design-ban',
        options: [
          { name: '少なめ（各1〜3回）', good: '初心者でも考えやすく、得意キラーが残りやすい', bad: '苦手なキラーをすべては防げない' },
          { name: '多め（各5回以上）', good: '相手への対策がしっかり反映される', bad: '必要なキラー数が増えて長くなり、得意キラーも残りにくい' },
        ],
        pick: '**1v1は各3回、チーム戦は各5回**',
        why: '最も警戒する数体を落としても、選ぶ余地が残る数です。同じプールなら、初期バンを増減しても合計の操作回数は変わりません。変わるのは、ピックの前と後のどちらで多くバンするかです。',
        see: ['simple-settings', 'simple-math'],
      },
      {
        id: 'design-order',
        options: [
          { name: '交互（先・後・先・後）', good: '観戦者にも分かりやすく、進行ミスが起きにくい', bad: '先に動く側が常に一歩先に選べる' },
          { name: 'スネーク（先・後・後・先）', good: '先に選べる有利を打ち消しやすい', bad: '2手連続の番があり、慣れないと混乱する' },
        ],
        pick: 'まずは**交互**。先手の有利が問題になったら**スネーク**',
        why: 'スネークで初期バンが各3回や各5回のときは**後攻が先にピックする**ため、参加者への説明に含めてください。',
        see: ['simple-order'],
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
        see: ['custom-first', 'custom-rights'],
      },
      {
        id: 'design-last',
        options: [
          { name: '最後に残った1体', good: '両チームのバンで決まり、決着戦のキラーに納得感がある', bad: 'プールが大きいと追加バンが長い' },
          { name: 'どちらかがピック', good: '短く終わり、得意キラーで決着できる', bad: '最終セットを選んだ側が有利になる' },
        ],
        pick: '奇数のBOでは**最後に残った1体**',
        why: 'ピックが各チーム同数になり、決着戦だけ誰かの得意キラーになることを避けられます。先攻と後攻のバンの総数が揃うプールの大きさにしてください。',
        see: ['custom-steps', 'sides-rules'],
      },
      {
        id: 'design-timer',
        options: [
          { name: 'タイマーなし', good: '相談や初参加に優しい', bad: '長考で後の試合がずれる' },
          { name: 'タイマーあり', good: '進行の目安が全員に見える', bad: '短すぎると、チームで相談できない' },
        ],
        pick: '1v1は**30秒**、チーム戦は**45〜60秒**',
        why: 'タイマーは**0になっても警告だけ**です。時間切れの扱いを大会規定に書いておきます。枠を組むときは、推定時間に入室・準備の5〜10分を足すと安全です。',
        see: ['timer-default', 'timer-zero', 'prepare-rules'],
      },
    ],
  },

  recipes: {
    lead: '近い例をエディターで開き、キラーと数を直すのが早道です。部品の意味は[[custom]]で確認できます。',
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
    openHint: 'この例で完成しているのはルールだけです。ルーム設定は「Team vs Team」と同じセルフ進行になるので、スタッフが付く試合なら、スタッフ進行に変えてください。キラーも仮のものです。',
    limitsLead: '次のルールは、現在の手順では作れません。運用で補います。',
    limits: [
      { rule: '前のセットの勝敗で次の手順が変わる（敗者がピックなど）', instead: '全手順を対戦前に終える仕組みです。セットごとに1セットのルームを作り、結果に応じてチーム1・チーム2の招待リンクを渡し分けます。' },
      { rule: 'キラーの同時・非公開バンやピック', instead: '非公開にできるのは権利リクエストだけです。公開の交互かスネークに置き換えます。' },
      { rule: '全セット共通のマップのバン', instead: 'マップのバンは、そのセットだけに有効です。どのセットでも使わないマップは、最初からキラーのマップに入れません。詳しくは[[pool-map-draft]]。' },
      { rule: '同じキラーの再使用・チーム別のプール', instead: 'プールは共通で、1体は1回だけ使えます。別々のルームに分けます。' },
      { rule: '時間切れの自動スキップ', instead: 'スタッフ進行にし、規定に沿ってスタッフが代理操作します。' },
    ],
  },

  prepare: {
    rules: [
      '使用キラーと、BO数・バン数・順番。エディターのプレビューと同じ順で書くと食い違いません。',
      '**どちらがチーム1か。**先攻や優先権がチーム1に付くルールでは特に大切です。',
      '時間切れの扱い。例：「1回目は注意、2回目からはスタッフが残りの先頭のキラーを選ぶ」。代わりに選べるのはスタッフ進行だけなので、セルフ進行では注意や裁定で対応します。',
      '押し間違いの扱い。例：「次の相手の操作までに申し出れば、取り消しを認める」。',
      '切断したときに待つ時間と、戻らないときの扱い（キャプテンの交代、代理操作、作り直しなど）。再接続猶予の秒数と揃えておきます。',
      '遅刻と棄権の扱い、裁定する人、確定後に誤りが見つかったときの扱い。',
    ],
    rulesSee: ['timer-zero', 'join-grace', 'live-fix'],
    rehearsal: [
      'テンプレートからルームを1つ作り、名前、ルームの種類、開始方法、招待方法が思ったとおりか確かめる。',
      '1人で試すなら、作成者のリンク（スタッフリンクか設定リンク）は普段のブラウザ、チーム1は別のブラウザ、チーム2はシークレットウィンドウで開く。共通リンクなら、両チームとも同じリンクを使う。',
      '両チームを準備完了にする。自動開始ならそのまま始まり、スタッフが開始する設定なら**押すまで始まらない**ことを確かめる。',
      '1手進めて、取り消しを試す。**スタッフ進行**ならスタッフが取り消し、一時停止、再開、代理操作も1回ずつ行う。**セルフ進行**なら一方がリクエストし、相手が承認する。',
      '最後まで進め、確認画面で{{room.actionModal.peek}}を押し、ボードに戻れることを確かめる。',
      'スタッフ進行ならスタッフ、セルフ進行なら両チームのキャプテンが確定する。結果ページと画像を、実際に告知する場所で見てみる。',
    ],
    rehearsalNote: '同じブラウザで同じルームの別リンクから入り直すと、役割が入れ替わります。スタッフや作成者の画面が選手の画面に変わったら、これが原因です。',
    rehearsalSee: ['live-invite', 'check-preview', 'live-powers'],
    rolesHead: ['担当', 'すること', '必要なもの'],
    roles: [
      ['進行（スタッフ進行のみ）', '開始、一時停止、取り消し、代理操作、全ルームの結果の確定。1ルームにつき1人だけが操作する', 'スタッフリンク'],
      ['連絡', '呼び出し、リンクの送付、遅刻や棄権の確認', '招待リンク（スタッフリンクは不要）'],
      ['裁定', '規定に照らして判断し、進行に伝える', '大会規定'],
      ['記録・配信', '結果の共有、スコアと対戦表の更新、配信画面', '結果リンク。配信画面を開くならスタッフリンク'],
    ],
    rolesNotes: [
      'セルフ進行では、進行は対戦者が自分で行い、結果も両キャプテンが確定します。大会側は連絡・裁定・記録を受け持ちます。',
      '小さな大会なら、1人で兼ねて構いません。その場合も、**裁定してから操作する**順番は守ります。',
      'スタッフは全員が同じ権限を持ち、1ルームに4人までです。操作する人を決めておくと、二重の操作を防げます。',
      'スタッフの操作は履歴に残ります。後から経緯を確かめられます。',
    ],
    rolesSee: ['live-powers', 'live-staff'],
  },

  run: {
    progress: (d, n) => `${n}件中${d}件を確認済み`,
    clear: 'チェックを消す',
    steps: [
      {
        id: 'run-setup',
        when: '開始の30〜60分前',
        checks: [
          'テンプレートから試合の数だけルームを作った',
          'ルーム名に、組や試合番号を入れた',
          'ルームの種類、開始方法、招待方法が予定どおりになっている',
          'キラープールが今回の規定と同じ',
          '作成者のリンクを、参加者に渡していない（スタッフリンクは担当スタッフだけ、設定リンクは作成者だけが使う）',
        ],
        note: '開始しないルームは、作成から24時間で消えます。前日にまとめて作らず、当日に用意してください。種類は後から変えられません。',
        see: ['create-custom', 'overview-life'],
      },
      {
        id: 'run-invite',
        when: '集合時',
        checks: [
          'どちらがチーム1かを、規定（予選順位など）と照らし合わせた（決まりがなければ不要）',
          '招待リンクを対戦する人だけに送った（チーム専用なら各チームのもの、共通なら全員に同じもの）',
          '表示名を見て、本人が正しいチームにいることを確かめた（リンクは本人確認にならない）',
          '各チームのキャプテンが決まっている（上限が1人のチームは自動で決まる）',
          'チーム名かプレイヤー名が正しく出ている',
        ],
        see: ['live-invite', 'join-size'],
      },
      {
        id: 'run-start',
        when: '開始',
        checks: [
          '順番、時間切れ、取り消しの扱いを両チームに伝えた',
          'ルールを変える必要がないことを確かめた（開始後は変えられない）',
          '両チームが準備完了になっている',
          '始まったことを確かめた（スタッフ開始なら、スタッフが開始を押した）',
        ],
        note: 'ルールを保存し直すと、両チームの準備完了が外れます。もう一度押してもらってください。',
        see: ['live-lobby', 'join-start'],
      },
      {
        id: 'run-live',
        when: '進行中',
        checks: [
          'コイントスの確認で止まっていない（両チームの確認が必要）',
          '間違いの申し出には、規定に沿って対応した（スタッフ進行はスタッフが取り消し、セルフ進行は相手が承認）',
          'スタッフ進行：代理操作をしたら、「なし」に戻した',
          'スタッフ進行：一時停止したら、理由を両チームに伝え、解消後に再開した',
        ],
        note: '一時停止と代理操作は、スタッフ進行だけの操作です。一時停止中は代理操作ができないので、先に再開してから代わりに選びます。',
        see: ['live-staff', 'trouble'],
      },
      {
        id: 'run-result',
        when: '全手順の終了後',
        checks: [
          '確認画面で「ボードを見る」を押し、内容を両チームと読み合わせた',
          '各セットのキラー、マップ、先キラーに間違いがない',
          '間違いがあれば、確定の前に直した（セルフ進行は、相手の承認を得て取り消す）',
          '最終結果を確定した（スタッフ進行はスタッフ、セルフ進行は両キャプテン。以後は誰も変更できない）',
          '結果のリンクか画像を共有した',
        ],
        note: '**スタッフ進行では、自動開始でもトラブルがなくても、各ルームでスタッフの確定が必要です。**確定するまで、結果の共有ページはできません。',
        see: ['live-result', 'live-fix'],
      },
      {
        id: 'run-next',
        when: '対戦が終わったら',
        checks: [
          'スコアと勝者を、大会の記録に書いた',
          '次の試合のルームを、同じテンプレートから新しく作った',
          '前のリンクを使わないように伝え、新しいリンクを送った',
        ],
        note: '結果ページの「このルールで新しいルームを作成」が引き継ぐのは、ルールだけです。スタッフ進行などの設定ごと使うなら、テンプレートから作ります。',
        see: ['create-template', 'plan-tool'],
      },
    ],
  },

  trouble: {
    tool: 'ツールでの操作',
    event: '大会として決めること',
    list: [
      {
        q: '間違ったキラーで確定された',
        tool: '**スタッフ進行：**{{room.staff.pause}}で止め、{{room.undo.staff}}で最後の操作から1つずつ戻し、{{room.staff.resume}}を押します。**セルフ進行：**キャプテンが{{room.undo.request}}を押し、相手が承認すると1つ戻ります。',
        event: '取り消しを認めるかどうか。相手がすでに次の手を考えて動いた後なら、認めない規定もありえます。両チームに同じ基準を使います。',
        see: ['live-fix'],
      },
      {
        q: 'キャプテンが切断した・戻ってこない',
        tool: '同じブラウザで開き直せば戻れます。手番のタイマーは自動で止まります。**スタッフ進行：**{{room.staff.participants}}から別のメンバーを{{room.members.makeCaptain}}で交代させるか、{{room.staff.actFor}}で代わりに選びます。**セルフ進行：**[[join-grace]]を過ぎると、チームメイトが{{room.claim}}を押せます。代わる人がいなければ、戻るのを待つか、ルームを作り直します。',
        event: '何分待つか。誰が代わるか。代理で選ぶなら、そのキラーを誰が決めるか（本人への電話、副キャプテンなど）。',
        see: ['join-grace', 'live-staff'],
      },
      {
        q: '代理操作を選んだのに、キラーを選べない',
        tool: '一時停止中なら、{{room.staff.resume}}を押します。それでも選べないときは、今がそのチームの手番かどうかを確かめます。',
        event: '特にありません。再開するとタイマーも動くので、選ぶキラーを聞いてから再開します。',
        see: ['live-staff'],
      },
      {
        q: 'タイマーが0になったのに進まない',
        tool: '仕様です。警告だけで、手番は続きます。本人が選ぶのを待ちます。スタッフ進行なら、{{room.staff.actFor}}で代わりに選ぶこともできます。',
        event: '注意で済ませるか、別の対応をとるか。スタッフが代わりに選ぶなら、どのキラーにするか。',
        see: ['timer-zero', 'prepare-rules'],
      },
      {
        q: 'コイントスの後で止まっている',
        tool: '両チームが結果を確認するのを待っています。反応のないチームに声をかけ、{{room.toss.confirm}}を押してもらいます。スタッフ進行なら、{{room.staff.actFor}}でそのチームを選び、代わりに確認できます。',
        event: 'コイントスの結果は変わらないので、判断は不要です。やり直しの要求に応じるかどうかだけ、決めておきます。',
        see: ['live-staff'],
      },
      {
        q: '準備完了が勝手に外れた',
        tool: 'ルールやルーム設定を保存したか、キャプテンが交代したときに外れます。もう一度押してもらいます。',
        event: '設定を変えたのなら、何を変えたかを両チームに伝えます。',
        see: ['live-lobby'],
      },
      {
        q: '手動で始めるはずが、勝手に始まった',
        tool: 'セルフ進行は必ず自動開始で、「スタッフ進行」にしただけでも自動開始のままです。開始後は変えられないので、続けるか、中止してルームを作り直します。次からは、テンプレートをスタッフ進行にし、{{editor.room.startMode}}も{{editor.room.startStaff}}に直します。',
        event: '始まった内容をそのまま有効にするか、作り直すか。コイントスも引き直しになります。',
        see: ['join-start'],
      },
      {
        q: '参加できない人がいる',
        tool: '満員、古いリンク、共通リンクで開始した後、のどれかです。今のリンクを送り直すか、開始前なら人数の上限を上げます。開始後でも、チームごとのリンクなら空きがあれば入れます。共通リンクでは対戦に加われないので、必要ならルームを作り直します。会場から一斉に入ったときは、1分待ってもう一度開きます。',
        event: 'その人がいないまま始めるか、何分待つか。',
        see: ['join-invite', 'join-size'],
      },
      {
        q: '違うチームに入った・関係ない人が入った',
        tool: '**スタッフ進行：**{{room.staff.participants}}で{{room.members.remove}}を選び、使ったリンクも取り替えて、正しい人だけに送り直します。**セルフ進行：**参加者を外せません。共通リンクで自分でチームを選ぶルームなら、開始前は本人が選び直せます。それ以外は、ルームを作り直して新しいリンクを送ります。',
        event: '作戦が見られたおそれがあるなら、最初からやり直すかどうか。',
        see: ['live-invite'],
      },
      {
        q: 'スタッフ用の操作が出てこない',
        tool: 'セルフ進行のルームか、参加者用のリンクで入っています。スタッフリンクを開き、{{room.join.asNew}}を選びます。セルフ進行は、後からスタッフ進行に変えられません。',
        event: 'セルフ進行のまま続けるか、作り直すか。続けるなら、間違いの取り消しも結果の確定も、両キャプテンに任せます。',
        see: ['room-type', 'live-powers'],
      },
      {
        q: '確認画面が出て、ボードや修正ボタンが見えない',
        tool: '{{room.actionModal.peek}}を押すと閉じ、取り消しができます。スタッフ進行なら、スタッフは{{room.staff.override}}も使えます。確定するときは{{room.finalize.button}}を押します（セルフ進行では両キャプテン）。',
        event: '特にありません。読み合わせが済むまで、確定しないでください。',
        see: ['live-result'],
      },
      {
        q: '確定した結果が間違っていた',
        tool: '変更できません。新しいルームで作り直し、正しい結果のリンクを共有します。',
        event: '正しい結果をどう確認し、どこで訂正を告知するか。対戦が始まっていたら、その試合をどう扱うか。',
        see: ['live-result', 'overview-life'],
      },
      {
        q: 'テンプレートを直したのに、ルームのルールが変わらない',
        tool: 'ルームは作成時のコピーを使います。開始前なら{{room.lobby.editRules}}で直すか、テンプレートから作り直します。',
        event: 'ほかの試合と条件が揃っているか。すでに始まった試合があれば、そちらに合わせるかどうか。',
        see: ['overview-model'],
      },
      {
        q: 'ルームが消えた',
        tool: '未開始は作成から24時間、進行中は最後の操作から24時間、確定後は7日で閉じます。確定した結果のリンクは、30日間使えます。',
        event: '途中で消えた試合は、新しいルームで最初から行うか、記録をもとに続きを決めます。',
        see: ['overview-life'],
      },
    ],
  },
};

const en: OrganizerContent = {
  head: {
    pageTitle: 'Event guide',
    title: 'Running an event',
    lead: 'Choose a setup that fits your event, prepare it, and get through the day. What each setting does is explained in the room guide.',
    goals: [
      { to: 'example', title: 'Use a finished setup', body: 'Choose the closest one and take it to the editor' },
      { to: 'recipes', title: 'Rebuild my event’s rules', body: 'Find the settings for what you want to do' },
      { to: 'run', title: 'Check what to do on the day', body: 'From preparation to the next match' },
      { to: 'trouble', title: 'Something is wrong right now', body: 'Look up what you see: what to press, and what to decide' },
    ],
  },
  leads: {
    plan: 'This tool handles the killer bans and picks of one match at a time. The rest is for your event to settle.',
    example: 'Each one is complete: room settings and rules. Take the closest and change only what you need.',
    design: 'The upsides and downsides of each choice when you set the numbers yourself, and what to use when in doubt.',
    recipes: 'Start from the wording in your rulebook.',
    prepare: 'Do this before the day, and nobody has to hesitate during a match.',
    run: 'Go through it for every match, and simply tick what does not apply to your room. Your ticks stay in this browser, so clear them before the next match.',
    trouble: 'Each entry separates **what to press** from **what your event has to decide**. When in doubt, first ask both teams to hold their next action. In a staffed room, pausing makes sure of it.',
  },
  plan: {
    head: ['Topic', 'In the tool', 'Managed by you'],
    rows: [
      ['Choosing killers', 'Order of bans and picks, killers left, result', 'Why these killers, and announcing them'],
      ['Running a match', 'Ready, start, pause, acting for a team', 'Meeting times, late teams, forfeits, playing the match'],
      ['Winning', '—', 'Scores, who advances, bracket, standings'],
      ['Maps and starting sides', 'Maps for each killer, banning and picking maps, who starts on killer', 'Which maps are allowed, in-game settings'],
      ['Time', 'A guide for each action, with a warning', 'Penalties, the time slot of a match'],
      ['Contact', 'Links to join', 'Calling teams, announcements, rulings'],
      ['Records', 'A page with the final result (30 days), history', 'Keeping it for longer, statistics of the event'],
    ],
    note: 'Nothing carries over between matches. If killers used before are banned later on, edit the pool for each match.',
    order: [
      'Decide **how long one match may take**. That limits the best-of and the number of killers.',
      'Choose the closest of the [[example]].',
      'Count **the staff who can operate rooms**. With none, use self-service. In staffed rooms, how many matches one person watches decides between an automatic start and a start by hand. Either way, staff finalize the result in every room.',
      'Change only what differs: see [[design]] for the numbers and [[recipes]] for special steps.',
      'Save it as a template, and do one [[prepare-rehearsal]].',
    ],
  },
  examples: {
    labels: {
      assumes: 'Meant for',
      room: 'Room settings',
      rules: 'Rules',
      flow: 'How the draft goes',
      why: 'Why it is set up like this',
      watch: 'Watch out for',
      changes: 'If you want to change it',
      changeHead: ['You want', 'Setting', 'Effect'],
      open: 'Open this setup in the editor',
      openHint: 'Opens as a new template with exactly these room settings and rules. Nothing is created until you save. The killers are an example: choose your own.',
      time: 'Estimate',
      choices: 'Choices',
      noLimit: 'None',
      sidesOff: 'Settled outside the room',
      sidesOn: 'Decided in the draft',
      sets: (n) => `Best of ${n}`,
      killers: (n) => `${n} killers`,
      phaseTimer: (a, b) => `${a} seconds per initial ban, ${b} per pick and extra ban`,
    },
    note: 'Estimates count 20 seconds for each ban and pick. Confirming coin tosses, joining and getting ready are not included.',
    list: [
      {
        id: 'casualDuel',
        part: 'example-1v1',
        fits: 'Just two players, no staff',
        template: 'Casual 1v1',
        assumes: 'One on one with a friend or someone from your community, with nobody running it. The same setup as the “1v1” template on the home page.',
        flow: '3 bans each, 1 pick each (sets 1 and 2), 1 more ban each, and the killer left is set 3.',
        why: [
          'Self-service: it starts when both are ready, and the two of them finalize the result.',
          'One link to paste into a chat. The first two to join play.',
          'Teams are limited to one member, so whoever joins is captain automatically and has no role to choose.',
          'With 11 killers there is only 1 extra ban each, so newcomers can follow.',
        ],
        watch: [
          'A spectator who opens the link first takes a seat. Send it only to the two players.',
          'The display names appear in the shared result.',
          'An undo needs the opponent’s approval. If you slip, say so at once.',
        ],
        changes: [
          { want: 'Someone to watch over it', how: 'Set the room type to staffed', effect: 'Staff can undo and act for a player, and they finalize the result' },
          { want: 'A shorter draft', how: 'Use 9 killers', effect: 'No extra bans, and 8 choices' },
          { want: 'A team match', how: 'Use “Team vs Team” on the home page', effect: 'One link per team, and captains do the choosing' },
        ],
        see: ['room-type', 'join-invite', 'simple-math'],
      },
      {
        id: 'quickDuel',
        part: 'example-quick',
        fits: 'One set per match, many matches',
        template: '1v1 qualifier BO1',
        assumes: 'The qualifiers of a 1v1 event with many players. One set decides a match, and each staff member watches several matches and finalizes each result.',
        flow: '3 bans each, 1 more ban each, and the killer left is played. There are no picks.',
        why: [
          'Bans alone narrow the pool to one killer, so nobody’s favorite decides the match. It takes 8 choices.',
          'The start is automatic, so nobody waits for staff. It is staffed, so they can step in when needed.',
          'Each player has a link, so you settle who is on which side in advance. It is not first come, first served as with a shared link.',
          'A 30-second timer shows the pace to everyone waiting.',
        ],
        watch: [
          '**Staff must finalize the result in every room, even if nothing went wrong.** The players cannot do it, so open each room as it ends.',
          'A link does not prove who someone is: anyone who has it can take the seat. Send it only to that player, and check the display names at check-in.',
          'Second makes the last ban and so decides which of the final two stays. That is why a coin toss decides who is First.',
          'The timer only warns. Write in your rulebook what happens at zero.',
          'If many people join from one venue’s connection at once, joining may be limited for a moment (about 30 per minute). Call them in small groups.',
        ],
        changes: [
          { want: 'Let players pick a killer', how: 'Best of 3 with 11 killers', effect: '1 pick each. 10 choices, and up to 3 sets to play' },
          { want: 'Even shorter', how: '2 bans each with 7 killers', effect: '6 choices, but players can remove fewer killers' },
          { want: 'No staff available', how: 'Set it to self-service', effect: 'Nobody can help after the start. The players undo mistakes and finalize the result together' },
        ],
        see: ['join-start', 'timer-zero', 'design-last'],
      },
      {
        id: 'teamGroups',
        part: 'example-groups',
        fits: 'Several matches at once, few staff',
        template: 'Team qualifier BO3',
        assumes: 'A group stage for teams of five. Several matches run at the same time, and one staff member watches 2 to 4 rooms and finalizes each result.',
        flow: '5 bans each, 1 pick each (sets 1 and 2), 1 more ban each, and the killer left is set 3.',
        why: [
          'The start is automatic: each match begins once it is ready, without waiting for staff.',
          'It is staffed, so if someone drops out or slips during a draft, staff can go into that room and fix it.',
          'With one link per team nobody can choose the wrong team by mistake, and it lets latecomers join during the draft.',
          'With 15 killers, teams get 5 bans each to prepare for the opponent and only 1 extra ban each.',
        ],
        watch: [
          '**Staff must finalize the result in every room, even if nothing went wrong.** The captains cannot do it, so watch for the end of each draft you look after.',
          'You need one room per match. Only 10 can be created per minute, so do not leave them all to the last moment.',
          'Put the group and match number in the title, so staff can tell the rooms apart.',
          'A team holds 5 people. Raise that first if substitutes or coaches should join.',
          'Staff can have different rooms open in tabs of one browser.',
        ],
        changes: [
          { want: 'Start all matches together', how: 'Set the start to staff start', effect: 'They begin on time, but staff press start in every room' },
          { want: 'More variety', how: 'Use 25 killers', effect: '12 extra bans in total: 24 choices instead of 14' },
          { want: 'Shorter matches', how: '3 bans each with 11 killers', effect: '10 choices, with less room to prepare for the opponent' },
        ],
        see: ['join-start', 'run-staff'],
      },
      {
        id: 'final',
        part: 'example-final',
        fits: 'One match done carefully, seeding counts',
        template: 'Final BO5',
        assumes: 'A final in which the higher seed is Team 1. Staff attend to this one match, and the first to win 3 sets wins the event.',
        flow: 'Team 1 chooses who goes first, 5 bans each, 2 picks each (sets 1 to 4), 2 more bans each, and the killer left is set 5. The picking team starts on killer in sets 1 to 4, and a coin toss decides set 5.',
        why: [
          'The higher seed chooses instead of always going first. That rewards the group stage, and you need not decide which is better.',
          '2 picks each bring out favorite killers, while both teams’ bans decide the killer of set 5.',
          'A coin toss decides the starting side of set 5, so the team with the last ban does not get a second advantage.',
          'It is staffed **and** started by staff, so nothing begins before the introductions and equipment checks are done.',
        ],
        watch: [
          '**Give the Team 1 link to the higher seed.** Mixed up, the right to choose goes to the wrong team.',
          'The reconnect time is 90 seconds and a team holds 8 people, to leave room for discussion.',
          'The steps use exactly 19 killers. Swap killers freely, but another number is an error.',
        ],
        changes: [
          { want: 'Ignore seeding', how: 'Set First to a coin toss', effect: 'It no longer matters who gets which link' },
          { want: 'Soften the advantage of picking first', how: 'Make the picks F S S F', effect: 'Second picks two in a row. Second still makes the last ban' },
          { want: 'Shorten it to a best of 3', how: '1 pick each, 3 sets and 17 killers', effect: '16 choices. Set 3 is now the decider, so move the coin toss for the starting side there' },
        ],
        see: ['custom-first', 'sides-rules', 'design-first'],
      },
      {
        id: 'stream',
        part: 'example-stream',
        fits: 'With casters and an audience',
        template: 'Streamed match BO3',
        assumes: 'A team match on stream. It starts on the caster’s cue and moves at a pace viewers can follow. One person runs it and another handles the stream.',
        flow: 'Coin toss, 4 initial bans each (30 seconds per ban), 1 pick each (sets 1 and 2, 60 seconds per pick), 1 more ban each (60 seconds per ban), and the killer left is set 3.',
        why: [
          'Staff start it, so the casters can get ready first.',
          'Only the initial bans are in the first phase, at a quick 30 seconds. The picks and the extra bans are in the second, with 60 seconds to discuss and explain.',
          'With alternating turns, viewers can tell who is next.',
          '13 killers and 12 choices keep the draft from dragging on.',
        ],
        watch: [
          'There is no link for spectators. Open the screen for the stream with the staff link. **It comes with every staff power**, so give it only to someone you trust, and agree that they do not touch the controls.',
          'Staff do not see the killer a captain is considering. Showing a player’s screen could give away their plans.',
          'Never show the invitation links on stream. If it happens, replace them at once.',
          'If the stream has a delay, also decide whether players may watch it.',
        ],
        changes: [
          { want: 'More time for casting', how: 'Set the timer of the second phase to 90 seconds', effect: 'Up to 30 seconds more for each of 4 actions. Staff can also pause' },
          { want: 'More to see', how: 'Best of 5 with 17 killers, 2 picks and 2 extra bans each', effect: '16 choices, and up to 5 sets to play' },
          { want: 'No waiting for a cue', how: 'Set the start to automatic', effect: 'It begins when both are ready, whether or not the casters are' },
        ],
        see: ['custom-blocks', 'live-staff', 'live-invite'],
      },
    ],
  },

  design: {
    presetLead: 'Setups for Simple that use the last killer left for the final set. See [[simple-math]] for how the numbers work.',
    presetHead: { use: 'Good for', setup: 'Setup', actions: 'Choices and time', why: 'Why' },
    presets: [
      { kind: 'team', sets: 1, pool: 9, bans: 3, use: 'Quick qualifiers', why: 'Only one set is played, so bans alone narrow the pool to one killer.' },
      { kind: 'duel', sets: 3, pool: 11, bans: 3, use: '1v1 and small events', why: 'Easy to follow for newcomers, with little waiting.' },
      { kind: 'team', sets: 3, pool: 15, bans: 5, use: 'Standard team matches', why: '5 bans each leave room for preparation, with only 1 extra ban each.' },
      { kind: 'team', sets: 3, pool: 25, bans: 5, use: 'Strategic team matches', why: 'A wide choice of killers, and 6 more bans each after the picks.' },
      { kind: 'team', sets: 5, pool: 19, bans: 5, use: 'Semifinals and finals', why: '2 picks each bring out favorite killers, with 2 extra bans each.' },
    ],
    presetSetup: (s, p, b) => `BO${s}, ${p} killers, ${b} bans each`,
    presetTemplateName: (k, s, p, b) => `${k === 'team' ? 'Team match' : '1v1'} BO${s}, ${p} killers, ${b} bans each`,
    presetNote: 'This compares only the numbers. For a setup with staff and start decided too, use the [[example]].',
    tryIt: 'Open in editor',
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
        see: ['pool-killers', 'simple-math'],
      },
      {
        id: 'design-ban',
        options: [
          { name: 'Few (1 to 3 each)', good: 'Easy for newcomers, and favorite killers survive', bad: 'Teams cannot remove every killer they fear' },
          { name: 'Many (5 or more each)', good: 'Rewards preparing for the opponent', bad: 'Needs a larger pool and so takes longer, and favorites rarely survive' },
        ],
        pick: '**3 each for 1v1, 5 each for teams**',
        why: 'Teams can remove the few killers they fear most and still have a real choice. With the same pool, changing this number does not change the total number of choices, only how many bans come before the picks and how many after.',
        see: ['simple-settings', 'simple-math'],
      },
      {
        id: 'design-order',
        options: [
          { name: 'Alternating (F S F S)', good: 'Clear to viewers, and hard to get wrong', bad: 'The team that acts first is always one step ahead' },
          { name: 'Snake (F S S F)', good: 'Softens the advantage of acting first', bad: 'Teams act twice in a row, which can confuse newcomers' },
        ],
        pick: 'Start with **alternating**. Move to **snake** if acting first proves too strong',
        why: 'With snake and 3 or 5 initial bans each, **Second picks first**, so tell your players.',
        see: ['simple-order'],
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
        see: ['custom-first', 'custom-rights'],
      },
      {
        id: 'design-last',
        options: [
          { name: 'Last killer left', good: 'Shaped by both teams’ bans, so the decider feels fair', bad: 'A large pool needs many extra bans' },
          { name: 'One team picks', good: 'Shorter, and settled on a favorite killer', bad: 'Favors the team that picks the last set' },
        ],
        pick: '**Last killer left** for any odd best-of',
        why: 'Both teams get the same number of picks, and the decider is nobody’s specialty. Choose a pool size that gives both teams the same number of bans.',
        see: ['custom-steps', 'sides-rules'],
      },
      {
        id: 'design-timer',
        options: [
          { name: 'No timer', good: 'Kind to newcomers and team discussion', bad: 'Long thinking delays later matches' },
          { name: 'Timer', good: 'Everyone sees the expected pace', bad: 'If too short, teams cannot talk it over' },
        ],
        pick: '**30 seconds** for 1v1, **45 to 60 seconds** for teams',
        why: 'The timer **only warns at zero**, so write down what happens when time runs out. When scheduling, add 5 to 10 minutes to the estimate for joining and getting ready.',
        see: ['timer-default', 'timer-zero', 'prepare-rules'],
      },
    ],
  },

  recipes: {
    lead: 'The quick way: open the closest example in the editor and adjust the killers and numbers. For what the building blocks mean, see [[custom]].',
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
    openHint: 'Only the rules are finished here. The room settings are those of “Team vs Team”, which is self-service: change it to staffed if staff will run the match. The killers are placeholders too.',
    limitsLead: 'These rules cannot be built today. Here is how to work around them.',
    limits: [
      { rule: 'Steps that depend on who won the last set (such as loser picks)', instead: 'Every step is completed before play. Create a one-set room for each set, and hand out the Team 1 and Team 2 links according to the result.' },
      { rule: 'Hidden or simultaneous killer bans or picks', instead: 'Only rights requests can be private. Use open bans in alternating or snake order.' },
      { rule: 'Map bans that count for the whole series', instead: 'A map ban counts for its own set only. Leave maps nobody should play out of the killers’ maps. See [[pool-map-draft]].' },
      { rule: 'Using a killer twice, or a separate pool for each team', instead: 'The pool is shared and each killer is used once. Split the match into separate rooms.' },
      { rule: 'Skipping a turn when time runs out', instead: 'Use a staffed room and have staff act for the team as your rules say.' },
    ],
  },

  prepare: {
    rules: [
      'The killers, the best-of, the number of bans and the order. Write them in the order of the editor’s preview, and the two will agree.',
      '**Who is Team 1.** This matters most when Team 1 goes first or has priority.',
      'What happens when time runs out. For example: “A warning the first time; after that, staff choose the first killer left on the list.” Only staffed rooms let staff choose: with self-service, rely on warnings and rulings.',
      'What happens after a slip. For example: “An undo is granted if asked for before the opponent’s next action.”',
      'How long you wait for someone who disconnects, and what happens if they do not return (a new captain, staff acting for them, a new room). Match it to the captain reconnect time.',
      'Late teams and forfeits, who makes the rulings, and what happens if a mistake is found after the result is final.',
    ],
    rulesSee: ['timer-zero', 'join-grace', 'live-fix'],
    rehearsal: [
      'Create one room from your template, and check that the names, room type, start and invitations are what you expect.',
      'If you are alone, open the creator’s link (staff or setup link) in your usual browser, Team 1 in another browser, and Team 2 in a private window. With a shared link, both teams use the same one.',
      'Mark both teams as ready. With an automatic start it begins at once. With a staff start, make sure it does **not** begin until staff press start.',
      'Take one step, then try an undo. **Staffed:** staff undo it, then try pause, resume and acting for a team once each. **Self-service:** one side requests it and the other approves.',
      'Go through to the end, press {{room.actionModal.peek}} in the confirmation, and see that you are back at the board.',
      'Finalize it: staff in a staffed room, both captains in a self-service one. Then look at the result page and image where you will announce them.',
    ],
    rehearsalNote: 'Opening another link of the same room in the same browser swaps your role. If your staff or creator’s screen has turned into a player’s, this is why.',
    rehearsalSee: ['live-invite', 'check-preview', 'live-powers'],
    rolesHead: ['Role', 'Does', 'Needs'],
    roles: [
      ['Operator (staffed only)', 'Start, pause, undo, act for a team, finalize every room. Only one person per room touches the controls', 'Staff link'],
      ['Contact', 'Calls teams, sends links, checks on late teams and forfeits', 'Invitations (not the staff link)'],
      ['Referee', 'Decides by the rulebook, and tells the operator', 'The rulebook'],
      ['Records and stream', 'Shares results, updates scores and the bracket, runs the stream', 'Result links, and the staff link to show the room on stream'],
    ],
    rolesNotes: [
      'In self-service rooms the players run the draft themselves, and both captains finalize the result. The event takes care of contact, rulings and records.',
      'At a small event one person can do it all. Even then, **rule first and press afterwards**.',
      'All staff have the same powers, up to 4 in a room. Agree on who operates it, so nobody acts twice.',
      'What staff do is recorded in the history, so you can check later what happened.',
    ],
    rolesSee: ['live-powers', 'live-staff'],
  },

  run: {
    progress: (d, n) => `${d} of ${n} checked`,
    clear: 'Clear the ticks',
    steps: [
      {
        id: 'run-setup',
        when: '30 to 60 minutes before',
        checks: [
          'Created one room per match from the template',
          'Put the group or match number in the title',
          'The room type, start and invitations are as planned',
          'The killer pool matches the rulebook',
          'Kept the creator’s link from the participants (the staff link is for the staff in charge, the setup link for the creator)',
        ],
        note: 'A room that has not started is deleted 24 hours after it was created. Create rooms on the day, not the night before. The room type cannot be changed later.',
        see: ['create-custom', 'overview-life'],
      },
      {
        id: 'run-invite',
        when: 'Check-in',
        checks: [
          'Checked who is Team 1 against the rulebook, such as seeding (skip this if it does not matter)',
          'Sent the invitation only to those playing (each team its own link, or the same shared link for all)',
          'Checked by display name that the right people are in the right team (a link does not prove who someone is)',
          'Each team has a captain (automatic if a team is limited to one member)',
          'The team or player names are right',
        ],
        see: ['live-invite', 'join-size'],
      },
      {
        id: 'run-start',
        when: 'Start',
        checks: [
          'Told both teams about the order, running out of time and undoing',
          'No rule needs changing (it cannot be done after the start)',
          'Both teams are ready',
          'The draft has begun (with a staff start, staff pressed start)',
        ],
        note: 'Saving the rules again clears both ready marks. Ask the captains to press ready once more.',
        see: ['live-lobby', 'join-start'],
      },
      {
        id: 'run-live',
        when: 'During the draft',
        checks: [
          'It is not stuck at a coin toss (both teams have to confirm)',
          'Handled any slip by the rulebook (staffed: staff undo it; self-service: the opponent approves the undo)',
          'Staffed: after acting for a team, set it back to nobody',
          'Staffed: after a pause, told both teams why and resumed',
        ],
        note: 'Pausing and acting for a team exist only in staffed rooms. You cannot act for a team while paused: resume first, then choose for them.',
        see: ['live-staff', 'trouble'],
      },
      {
        id: 'run-result',
        when: 'After the last step',
        checks: [
          'Pressed “View board” in the confirmation and went through it with both teams',
          'The killer, map and starting side of every set are right',
          'Fixed anything that was not, before finalizing (self-service: undo with the opponent’s approval)',
          'Confirmed the final result (staffed: staff; self-service: both captains; nobody can change it from now on)',
          'Shared the link or image of the result',
        ],
        note: '**In a staffed room, staff must finalize every result, even with an automatic start and no trouble.** Until then there is no result page to share.',
        see: ['live-result', 'live-fix'],
      },
      {
        id: 'run-next',
        when: 'After the match',
        checks: [
          'Wrote the score and the winner in your records',
          'Created a new room for the next match from the same template',
          'Sent the new links, and told everyone not to use the old ones',
        ],
        note: '“New room with these rules” on the result page carries over the rules only. To keep staffed and the other room settings, create it from the template.',
        see: ['create-template', 'plan-tool'],
      },
    ],
  },

  trouble: {
    tool: 'What to press',
    event: 'What to decide',
    list: [
      {
        q: 'The wrong killer was confirmed',
        tool: '**Staffed:** press {{room.staff.pause}}, then {{room.undo.staff}} to go back one action at a time, then {{room.staff.resume}}. **Self-service:** a captain presses {{room.undo.request}}, and one action is undone once the opponent approves.',
        event: 'Whether to grant the undo. You may refuse once the opponent has acted on it. Use the same standard for both teams.',
        see: ['live-fix'],
      },
      {
        q: 'A captain disconnected or is not coming back',
        tool: 'They can return by opening the room again in the same browser. The timer of their turn stops by itself. **Staffed:** open {{room.staff.participants}} and use {{room.members.makeCaptain}} on another member, or choose for the team with {{room.staff.actFor}}. **Self-service:** after the [[join-grace]], a teammate can press {{room.claim}}. If nobody can take over, wait for them or create a new room.',
        event: 'How long to wait and who takes over. If staff act for the team, who names the killer (a phone call, a vice-captain).',
        see: ['join-grace', 'live-staff'],
      },
      {
        q: 'I act for a team, but cannot choose a killer',
        tool: 'If the draft is paused, press {{room.staff.resume}}. Otherwise check that it is that team’s turn.',
        event: 'Nothing. The timer runs again when you resume, so ask for the killer first.',
        see: ['live-staff'],
      },
      {
        q: 'The timer reached zero and nothing happened',
        tool: 'That is how it works: it only warns, and the turn goes on. Wait for the captain to choose. In a staffed room, staff can also choose for the team with {{room.staff.actFor}}.',
        event: 'Whether a warning is enough or you do something else. If staff choose for them, which killer.',
        see: ['timer-zero', 'prepare-rules'],
      },
      {
        q: 'It is stuck after a coin toss',
        tool: 'It waits for both teams to confirm the result. Ask the team that has not responded to press {{room.toss.confirm}}. In a staffed room, staff can also choose that team under {{room.staff.actFor}} and confirm for it.',
        event: 'Nothing about the toss: its result stands. Only decide in advance whether you would ever restart because of one.',
        see: ['live-staff'],
      },
      {
        q: 'A team is suddenly no longer ready',
        tool: 'Saving the rules or room settings clears it, and so does a change of captain. Ask the captain to press ready again.',
        event: 'If you changed a setting, tell both teams what changed.',
        see: ['live-lobby'],
      },
      {
        q: 'It began by itself, but I wanted to start it',
        tool: 'A self-service room always starts automatically, and so does a staffed one unless you say otherwise. This cannot be changed after the start: go on, or abandon it and create a new room. For next time, make your template staffed and set {{editor.room.startMode}} to {{editor.room.startStaff}}.',
        event: 'Whether what has happened so far counts, or you begin again with new coin tosses.',
        see: ['join-start'],
      },
      {
        q: 'Someone cannot join',
        tool: 'The team is full, the link is old, or it is a shared link and the draft has started. Send the current link again, or raise the team size before the start. After the start, a link for one team still works if there is room, but a shared link no longer lets anyone play: create a new room if they must. If a whole venue joined at once, wait a minute and open it again.',
        event: 'Whether to start without them, and how long to wait.',
        see: ['join-invite', 'join-size'],
      },
      {
        q: 'Someone is in the wrong team, or does not belong here',
        tool: '**Staffed:** open {{room.staff.participants}}, choose {{room.members.remove}} and replace the link they used. Send the new link only to the right people. **Self-service:** nobody can be removed. Where people choose their team through a shared link, they can switch before the start. Otherwise create a new room and send its links.',
        event: 'Whether to start over, if they may have seen the other team’s plans.',
        see: ['live-invite'],
      },
      {
        q: 'I do not see the staff controls',
        tool: 'The room is self-service, or you joined with a participant’s link. Open the staff link and choose {{room.join.asNew}}. A self-service room cannot be turned into a staffed one.',
        event: 'Whether to go on as self-service or create a new room. If you go on, leave undoing mistakes and finalizing to the two captains.',
        see: ['room-type', 'live-powers'],
      },
      {
        q: 'A confirmation covers the board and the controls',
        tool: '{{room.actionModal.peek}} closes it, and you can undo. In a staffed room, staff can also use {{room.staff.override}}. Press {{room.finalize.button}} when you are ready (both captains, in a self-service room).',
        event: 'Nothing. Just do not finalize before everyone has gone through the result.',
        see: ['live-result'],
      },
      {
        q: 'A finalized result is wrong',
        tool: 'It cannot be changed. Draft again in a new room and share the link to the correct result.',
        event: 'How to confirm the correct result and where to announce it, and what happens to a match already being played.',
        see: ['live-result', 'overview-life'],
      },
      {
        q: 'I changed the template, but the room still has the old rules',
        tool: 'A room uses a copy made when it was created. Before the start, use {{room.lobby.editRules}} in the room, or create a new one from the template.',
        event: 'Whether every match has the same conditions, and which version counts if some have already started.',
        see: ['overview-model'],
      },
      {
        q: 'The room is gone',
        tool: 'Rooms close 24 hours after creation if not started, 24 hours after the last action while drafting, and 7 days after they are finalized. The link to a finalized result works for 30 days.',
        event: 'Whether to draft again from the start, or settle the rest from your own records.',
        see: ['overview-life'],
      },
    ],
  },
};

export const ORGANIZER_CONTENT: Record<Lang, OrganizerContent> = { en, ja };
