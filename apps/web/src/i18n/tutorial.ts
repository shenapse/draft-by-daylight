// Strings for the interactive practice draft tutorial (for invited players).
export const tutorialEn = {
  'tutorial.nav': 'Try a draft',
  'tutorial.badge': 'Practice',
  'tutorial.pageTitle': 'Practice draft',
  'tutorial.roomTitle': 'Practice Draft (Tutorial)',
  'tutorial.team1': 'Your Team',
  'tutorial.team2': 'Opponent Team',
  'tutorial.playerYou': 'You',
  'tutorial.teammate': 'Alex',
  'tutorial.opponentCaptain': 'Bot Captain',
  'tutorial.opponentMember': 'Sam',
  'tutorial.stepCount': 'Step {current} / {total}',
  'tutorial.restart': 'Restart',
  'tutorial.exit': 'Home',
  'tutorial.viewResult': 'View result page',
  'tutorial.backToBoard': 'Back to draft board',
  'tutorial.joinHint': 'First time here? Practice the controls in a short mock draft (opens in a new tab).',
  'tutorial.resultNotice': 'This is a practice result preview. In a real room, a shareable link is created here and kept for 30 days.',

  // Step-by-step coaching messages
  'tutorial.step.claimCaptain.title': 'Claim captain to act for your team',
  'tutorial.step.claimCaptain.body':
    'In a team room, one member acts as captain. Select "Claim captain" below so you can ready up and make picks and bans.',
  'tutorial.step.ready.title': 'Mark your team as ready',
  'tutorial.step.ready.body':
    'The opponent is already ready. Select "Mark team as ready" to start the draft automatically.',
  'tutorial.step.toss.title': 'Confirm the coin toss',
  'tutorial.step.toss.body':
    'The coin toss decides who goes first. Both teams must select "Confirm" before the first turn begins.',
  'tutorial.step.tossWait.title': 'Waiting for the opponent to confirm',
  'tutorial.step.tossWait.body': 'Your confirmation is in. The opponent will confirm in a moment.',
  'tutorial.step.ban.title': 'Your turn to ban a killer',
  'tutorial.step.ban.body':
    'Select any killer to preview it in a confirmation window—nothing is locked in on a single tap. Teammates can see your tentative choice.',
  'tutorial.step.pick.title': 'Your turn to pick a killer',
  'tutorial.step.pick.body':
    'Choose a killer for your set and confirm. Made a mistake? You can always ask to undo from the bottom bar, and a timer reaching zero never skips your turn.',
  'tutorial.step.extraBan.title': 'Final ban — last killer becomes Set 3',
  'tutorial.step.extraBan.body':
    'Ban one more killer. Once only one killer remains in the pool, it is automatically assigned to Set 3.',
  'tutorial.step.waitOpponent.title': 'Opponent is choosing…',
  'tutorial.step.waitOpponent.body':
    'Wait a moment while the opponent makes their move. You can still browse killers, check history, or switch sound alerts with the speaker icon in the header.',
  'tutorial.step.undoWait.title': 'Undo requested',
  'tutorial.step.undoWait.body':
    'In a self-service room, the opponent approves undo requests. The practice opponent will accept in a moment.',
  'tutorial.step.abandonWait.title': 'Abandon requested',
  'tutorial.step.abandonWait.body':
    'Both captains must agree to abandon a draft. The practice opponent will respond in a moment.',
  'tutorial.step.abandoned.title': 'Draft abandoned',
  'tutorial.step.abandoned.body':
    'An abandoned draft creates no result. Select "Restart" to practice again from the lobby.',
  'tutorial.step.finalize.title': 'Review and confirm the final result',
  'tutorial.step.finalize.body':
    'Check the decided sets and select "Confirm final result". Once both teams confirm, the result is locked.',
  'tutorial.step.finalizeWait.title': 'Waiting for the opponent to confirm',
  'tutorial.step.finalizeWait.body': 'You confirmed the result. The opponent will confirm in a moment.',
  'tutorial.step.done.title': 'Practice complete!',
  'tutorial.step.done.body':
    'You are ready for a real draft. Try opening the result page preview or saving a share image, or restart to practice again.',
  'tutorial.step.result.title': 'Shared result preview',
  'tutorial.step.result.body':
    'Here you can review the sets, copy the result as text, download the history, or save a shareable PNG image.',
};

export const tutorialJa: Record<keyof typeof tutorialEn, string> = {
  'tutorial.nav': 'お試しドラフト',
  'tutorial.badge': '練習モード',
  'tutorial.pageTitle': 'お試しドラフト',
  'tutorial.roomTitle': 'お試しドラフト（練習用）',
  'tutorial.team1': 'あなたのチーム',
  'tutorial.team2': '対戦相手チーム',
  'tutorial.playerYou': 'あなた',
  'tutorial.teammate': '味方メンバー',
  'tutorial.opponentCaptain': '対戦相手（Bot）',
  'tutorial.opponentMember': '相手メンバー',
  'tutorial.stepCount': 'ステップ {current} / {total}',
  'tutorial.restart': 'やり直す',
  'tutorial.exit': 'ホームへ',
  'tutorial.viewResult': '結果ページを見る',
  'tutorial.backToBoard': 'ドラフト画面に戻る',
  'tutorial.joinHint': '初めての方は、お試しドラフトで操作を練習できます（別タブで開きます）。',
  'tutorial.resultNotice': 'これは練習用の結果プレビューです。本番のルームでは共有リンクが発行され、30日間閲覧できます。',

  // Step-by-step coaching messages
  'tutorial.step.claimCaptain.title': 'キャプテンになって操作権を取る',
  'tutorial.step.claimCaptain.body':
    'チーム戦では、代表者1名がキャプテンとして操作します。下の「キャプテンになる」を押しましょう。',
  'tutorial.step.ready.title': 'チームを準備完了にする',
  'tutorial.step.ready.body':
    '対戦相手はすでに準備完了です。「チームを準備完了にする」を押すとドラフトが始まります。',
  'tutorial.step.toss.title': 'コイントスの結果を確認する',
  'tutorial.step.toss.body':
    '先攻・後攻を決めるコイントスです。両チームが「確認」を押すまで次の手順には進みません。',
  'tutorial.step.tossWait.title': '相手の確認を待っています',
  'tutorial.step.tossWait.body': 'あなたの確認は完了しました。まもなく対戦相手も確認します。',
  'tutorial.step.ban.title': 'あなたの手番：キラーをバンする',
  'tutorial.step.ban.body':
    'キラーを選ぶと確認画面が開きます（1タップでは確定しません）。確定前の仮選択はチームメイトにも共有されます。',
  'tutorial.step.pick.title': 'あなたの手番：キラーをピックする',
  'tutorial.step.pick.body':
    '試合で使うキラーを選んで確定しましょう。間違えても画面下から取り消し申請でき、タイマーが0になっても自動スキップはされません。',
  'tutorial.step.extraBan.title': '最後のバン（残り1体がセット3に決定）',
  'tutorial.step.extraBan.body':
    'もう1体バンしましょう。プールに1体だけ残ったキラーが自動的にセット3に割り当てられます。',
  'tutorial.step.waitOpponent.title': '対戦相手が選択中です…',
  'tutorial.step.waitOpponent.body':
    '相手の手番が終わるまで少しお待ちください。待機中もキラー一覧や履歴の確認、ヘッダーのスピーカーアイコンでの通知音の切り替えができます。',
  'tutorial.step.undoWait.title': '取り消しをリクエスト中',
  'tutorial.step.undoWait.body':
    'セルフサービスルームでは相手チームの承認で1手戻せます。まもなく練習用の相手が承認します。',
  'tutorial.step.abandonWait.title': 'ドラフト中止を提案中',
  'tutorial.step.abandonWait.body':
    'ドラフトの中止には両キャプテンの合意が必要です。まもなく練習用の相手が応答します。',
  'tutorial.step.abandoned.title': 'ドラフトを中止しました',
  'tutorial.step.abandoned.body':
    '中止されたドラフトは結果を作成せずに終了します。もう一度練習するには「やり直す」を押してください。',
  'tutorial.step.finalize.title': '内容を確認して結果を確定する',
  'tutorial.step.finalize.body':
    '決まったセット内容を確認し、「結果を確定」を押しましょう。両チームが確定すると結果が固定されます。',
  'tutorial.step.finalizeWait.title': '相手の確定を待っています',
  'tutorial.step.finalizeWait.body': 'あなたの確定は完了しました。まもなく対戦相手も確定します。',
  'tutorial.step.done.title': 'お試しドラフト完了！',
  'tutorial.step.done.body':
    '本番に向けた基本操作はバッチリです。結果ページのプレビューや画像保存を試したり、「やり直す」から再挑戦できます。',
  'tutorial.step.result.title': '共有結果ページのプレビュー',
  'tutorial.step.result.body':
    '確定後の結果ページでは、セット一覧の確認・テキストコピー・履歴のダウンロード・共有用PNG画像の保存ができます。',
};
