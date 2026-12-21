// Strings for the invited-player quick guide (/guide).
export const guideEn = {
  'guide.nav': 'Guide',
  'guide.pageTitle': 'Player guide',
  'guide.title': 'Quick guide for players',
  'guide.summary': 'Run a live killer pick and ban draft with your opponent—no registration, just an invitation link.',
  'guide.tryCta': 'Try a 1-minute practice draft',
  'guide.tryHint': 'Practice the controls against a bot in your browser—no room creation needed.',

  // Section: 4-step flow
  'guide.flow.title': 'How a draft works',
  'guide.flow.1.title': '1. Join from your invitation link',
  'guide.flow.1.body':
    'Open the link sent by the organizer and enter a display name. If both teams share one link, pick your team in the lobby.',
  'guide.flow.2.title': '2. Claim captain and ready up',
  'guide.flow.2.body':
    'In a team room, one member selects "Claim captain" to act for the team. Once both captains mark ready, the draft begins.',
  'guide.flow.3.title': '3. Confirm toss, then ban and pick',
  'guide.flow.3.body':
    'After a coin toss, both teams must select "Confirm" to proceed. On your turn, selecting a killer opens a confirmation window before locking it in.',
  'guide.flow.4.title': '4. Confirm and share the result',
  'guide.flow.4.body':
    'When all steps finish, review the sets and confirm the final result. You can copy the result link, export history, or save a PNG image.',

  // Section: roles & room modes
  'guide.roles.title': 'By role and room type',
  'guide.roles.label': 'Role',
  'guide.roles.captain.tab': 'Team captain',
  'guide.roles.captain.1': 'Acts on behalf of the team: readying up, naming the team (if enabled), banning/picking, requesting undo, and confirming the final result.',
  'guide.roles.captain.2': 'Teammates can see your tentative killer selection while you review the confirmation window.',
  'guide.roles.captain.3': 'You can transfer captaincy to a teammate at any time from the lobby or the Members panel.',
  'guide.roles.member.tab': 'Team member',
  'guide.roles.member.1': 'Follows the live board and sees the captain’s tentative selection in real time.',
  'guide.roles.member.2': 'Does not submit bans or picks directly while a captain is active.',
  'guide.roles.member.3': 'If the captain disconnects and does not return before the countdown ends, you can claim captaincy and continue the draft.',
  'guide.roles.duel.tab': '1v1 player',
  'guide.roles.duel.1': 'You become your side’s active player automatically upon joining—no separate captain step.',
  'guide.roles.duel.2': 'Your display name is used as your side’s name and appears on the shared result page and PNG image. (In team rooms, display names stay inside the room only.)',
  'guide.roles.duel.3': 'If a single link is shared by both players, newcomers cannot join once the draft has started.',

  'guide.modes.staffed.title': 'Staffed room (tournaments, etc.)',
  'guide.modes.staffed.body':
    'Staff supervise the room and handle starting, pausing, undoing, and confirming the final result. Contact staff if something needs to be corrected.',
  'guide.modes.selfService.title': 'Self-service room (between teams)',
  'guide.modes.selfService.body':
    'No staff take part. The draft starts automatically when both captains are ready, and undo, abandon, and finalization are agreed between both captains.',

  // Section: special turns
  'guide.special.title': 'Special turns you may see',
  'guide.special.intro': 'Depending on the ruleset, you may encounter these steps in addition to standard bans and picks:',
  'guide.special.choice.title': 'Turn-order or starting-side choice',
  'guide.special.choice.body':
    'A card appears in the center of the screen to choose who goes first or who plays killer first. You can temporarily minimize it to inspect the board.',
  'guide.special.rights.title': 'Rights request (secret simultaneous choice)',
  'guide.special.rights.body':
    'Both teams privately submit their preferred right at the same time. Choices stay hidden until both teams have submitted.',
  'guide.special.maps.title': 'Maps and starting killer',
  'guide.special.maps.body':
    'Some rulesets assign a map to each killer or specify which team plays killer first in each set. These appear in the sets bar and killer pool.',

  // Section: FAQ
  'guide.faq.title': 'Common questions & safety nets',
  'guide.faq.1.q': 'Will tapping a killer lock it in immediately?',
  'guide.faq.1.a': 'No. Selecting a killer opens a confirmation window. Nothing is committed until you press the confirm button.',
  'guide.faq.2.q': 'What if we confirm the wrong killer by mistake?',
  'guide.faq.2.a':
    'Use "Request undo" at the bottom of the screen to ask the opponent to roll back one action (in a staffed room, ask staff). Coin toss results and already revealed rights requests are not rolled back.',
  'guide.faq.3.q': 'What happens if the timer reaches 0:00?',
  'guide.faq.3.a': 'The timer warns you, but your turn is never skipped and no killer is chosen automatically.',
  'guide.faq.4.q': 'I closed my browser or lost connection mid-draft.',
  'guide.faq.4.a':
    'Reopen the room in the same browser to reconnect automatically. If the active captain disconnects, the timer pauses automatically.',
  'guide.faq.5.q': 'If I change the language, does it change for everyone else?',
  'guide.faq.5.a': 'No. Each participant chooses English or Japanese independently without affecting anyone else.',
  'guide.faq.6.q': 'Any tips for following the draft more easily?',
  'guide.faq.6.a':
    'Use the header toggles to enable notification sounds, switch the action sequence view above the pool, search killers by name or alias, or open the Members, History, and Rules panels.',

  // Footer CTA
  'guide.footer.title': 'Ready to try it out?',
  'guide.footer.body': 'Walk through a short 7-killer mock draft against a bot before your match.',
};

export const guideJa: Record<keyof typeof guideEn, string> = {
  'guide.nav': '使い方',
  'guide.pageTitle': 'プレイヤー向け使い方ガイド',
  'guide.title': 'はじめてのプレイヤーガイド',
  'guide.summary': '登録不要・招待リンクだけで、対戦相手とリアルタイムにキラーのピック＆バンができるツールです。',
  'guide.tryCta': '1分でお試しドラフトを触ってみる',
  'guide.tryHint': 'ルーム作成不要。ブラウザ内でBot相手に操作を練習できます。',

  // Section: 4-step flow
  'guide.flow.title': '参加から終了までの流れ',
  'guide.flow.1.title': '1. 招待リンクから参加',
  'guide.flow.1.body':
    '主催者から届いたリンクを開き、表示名を入力して入室します。両チーム共通のリンクの場合は、ロビーで自分のチームを選びます。',
  'guide.flow.2.title': '2. キャプテン就任・準備完了',
  'guide.flow.2.body':
    'チーム戦では代表者1名が「キャプテンになる」を押して操作権を取ります。両チームの準備完了が揃うとドラフトが始まります。',
  'guide.flow.3.title': '3. コイントス確認＆バン・ピック',
  'guide.flow.3.body':
    'コイントスが出たら両チームが「確認」を押して進めます。手番ではキラーを選ぶと確認画面が開き、確定ボタンで決定します。',
  'guide.flow.4.title': '4. 結果を確定・共有',
  'guide.flow.4.body':
    'すべての手順が終わったらセット内容を確認して「結果を確定」を押します。共有リンクのコピーや履歴出力、PNG画像の保存ができます。',

  // Section: roles & room modes
  'guide.roles.title': '立場・ルーム形式ごとの違い',
  'guide.roles.label': '立場',
  'guide.roles.captain.tab': 'チーム戦（キャプテン）',
  'guide.roles.captain.1': 'チームを代表して操作します（準備完了・チーム名入力・バン/ピック・取り消し申請・最終確定）。',
  'guide.roles.captain.2': '確定前の仮選択は、同じチームのメンバーにもリアルタイムで共有されます。',
  'guide.roles.captain.3': 'キャプテン権はロビーや「メンバー」パネルからいつでも味方に譲れます。',
  'guide.roles.member.tab': 'チーム戦（メンバー）',
  'guide.roles.member.1': '盤面の進行や、キャプテンが仮選択しているキラーをリアルタイムで一緒に見られます。',
  'guide.roles.member.2': 'キャプテンがいる間は、メンバー側からバンやピックを確定する操作はありません。',
  'guide.roles.member.3': 'キャプテンが切断して一定時間戻らない場合、カウントダウン終了後にキャプテンを引き継いで続行できます。',
  'guide.roles.duel.tab': '1v1 プレイヤー',
  'guide.roles.duel.1': '入室と同時に自動で操作担当になるため、「キャプテンになる」操作は不要です。',
  'guide.roles.duel.2': '入力した表示名が対戦者名として共有結果ページやPNG画像にも載ります（チーム戦ではルーム内のみ表示されます）。',
  'guide.roles.duel.3': '2人で共通のリンクを使う場合、ドラフト開始後は新規参加できなくなります。',

  'guide.modes.staffed.title': 'スタッフあり（大会など）',
  'guide.modes.staffed.body':
    'スタッフが進行を管理します。開始・一時停止・取り消し・最終確定はスタッフが行うため、修正が必要な場合はスタッフに連絡してください。',
  'guide.modes.selfService.title': 'セルフサービス（チーム同士）',
  'guide.modes.selfService.body':
    'スタッフは参加しません。両キャプテンの準備完了で自動開始し、取り消し・中止・最終確定も両キャプテン同士で合意します。',

  // Section: special turns
  'guide.special.title': '本番で出てくる特殊な手番',
  'guide.special.intro': 'ルールセットによっては、通常のバン＆ピックに加えて次の手順が登場することがあります。',
  'guide.special.choice.title': '先攻・後攻や開始陣営の選択',
  'guide.special.choice.body':
    '画面中央に選択肢カードが表示されます。右上のボタンで一時的に畳んで盤面を確認してから選ぶこともできます。',
  'guide.special.rights.title': '権利リクエスト（同時・非公開提出）',
  'guide.special.rights.body':
    '両チームが希望する権利を同時に提出します。お互いの選択は両チームが提出し終えるまで公開されません。',
  'guide.special.maps.title': 'マップと先攻キラーの表示',
  'guide.special.maps.body':
    'ルールによってはキラーごとの指定マップや、各セットで先にキラーをプレイする側がセット欄・キラー一覧に表示されます。',

  // Section: FAQ
  'guide.faq.title': '安心仕様・よくある疑問',
  'guide.faq.1.q': 'キラーを1回タップしたらすぐ確定してしまいますか？',
  'guide.faq.1.a': 'いいえ。タップすると確認画面が開き、確定ボタンを押すまで決定しません。',
  'guide.faq.2.q': '間違えて別のキラーを確定してしまったら？',
  'guide.faq.2.a':
    '画面下の「取り消しをリクエスト」から、相手の承認を得て1手戻せます（スタッフありルームではスタッフに依頼）。※コイントス結果や公開済みの権利リクエストは巻き戻りません。',
  'guide.faq.3.q': 'タイマーが0秒になるとどうなりますか？',
  'guide.faq.3.a': '時間切れの警告が出るだけで、手番がスキップされたりランダム選択されたりすることはありません。',
  'guide.faq.4.q': '途中でブラウザを閉じた／回線が切れてしまった',
  'guide.faq.4.a':
    '同じ端末・ブラウザで開き直せば自動で復帰します。操作中のキャプテンが切断した場合はタイマーも自動停止します。',
  'guide.faq.5.q': '自分の言語を切り替えると他の人の画面も変わりますか？',
  'guide.faq.5.a': '変わりません。日本語／英語は参加者ごとに独立して切り替えられます。',
  'guide.faq.6.q': '画面を見やすく・気づきやすくするコツは？',
  'guide.faq.6.a':
    'ヘッダーの「通知音」をオンにすると手番や残り10秒を音で知らせてくれます。キラー一覧上部の手順表示の切替、キラー名・別名検索、メンバー／履歴／ルールパネルも活用できます。',

  // Footer CTA
  'guide.footer.title': '実際の画面で試してみましょう',
  'guide.footer.body': '本番の前に、キラー7体の短いお試しドラフトで操作感を確認できます。',
};
