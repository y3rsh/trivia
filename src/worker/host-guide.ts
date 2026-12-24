import type { z } from 'zod'
import type { Phase } from '../engine/game'
import type { Mode } from '../engine/pack'
import type { hostCommands } from '../engine/protocol'
import type { Snapshot } from '../engine/view'

export const hostActions = {
  start:
    'Start from the lobby with any number of teams, including zero. Registration stays open unless locked.',
  finish: 'End the game and display final standings. Reveal outstanding final wagers first.',
  next: 'From round, board or answer, enter the board, select the next sequential question, advance the round, or finish when the pack is exhausted.',
  endRound:
    'Leave the current round early and mark its remaining questions used. Available in round, board or answer after all final wager reveals.',
  board: 'Show the current board in a board-navigation round from round, board or answer.',
  select: 'Pick an unused questionId from round.questions. Reserve the final wager for last.',
  grant:
    'On the board, let an approved team pick by teamId, or pass null to return selection to the host.',
  reveal:
    'Show the prompt, open responses or buzzers and start the countdown together. Do not follow with open or startTimer.',
  open: 'Reopen responses after locking, or after judging the active buzzer incorrect. Check remaining eligible buzzers.',
  close: 'Lock responses and stop the timer from question, open or buzzed.',
  answer:
    'Reveal the solution and team submissions together, except for final wagers. Mark the question used and automatically score choice and closest responses.',
  showAnswers:
    'Submissions are visible by default in answer. Check answersVisible before toggling to hide or restore them. Final wagers use revealWager.',
  skip: 'Mark the active question used and advance without the normal answer reveal. Available before answer.',
  startTimer: 'Start or resume the countdown in question or open. Expiry locks responses.',
  pauseTimer: 'Pause the countdown in question or open and preserve remaining time.',
  resetTimer:
    'Restore the question duration with the timer stopped in question, open, buzzed or locked.',
  lockWagers: 'In wager, close betting and move to selected. Check responses[].wager first.',
  revealWager:
    'In answer, reveal and settle one approved team’s wager by teamId. Judge its submitted answer first.',
  judge:
    'Grade a team in buzzed, locked or answer. Use correct, incorrect or partial. Optional points apply only to partial credit, up to question.points. A new judgment replaces the previous one. The TV holds judged points until answer unless you show scores.',
  adjust:
    'Apply a nonzero signed points correction to a team. Supply a short reason for the ledger.',
  undo: 'Reverse a score entry using its ledger eventId, or omit it to reverse the latest eligible score. Game progression is unaffected.',
  addTeam:
    'Create a host-managed team while canAddTeams is true. Phone teams can join after start unless registration is locked.',
  approveTeam:
    'Approve a pending team while canAddTeams is true, or reject it using teamId and approved.',
  removeTeam: 'In the lobby, remove a team and invalidate its controller.',
  editTeam: 'Update the name and color of an existing team.',
  registration: 'Set locked to control whether new teams may join.',
  approvalRequired: 'Set enabled to control whether new phone teams need host approval.',
  transfer: 'Approve or reject a pending controller transfer. Look for teams[].transferPending.',
  screen:
    'Set the TV view to game, scores, intermission or welcome. Switch back to game to show the question.',
  media: 'Play, pause or restart the active question’s media on the TV after reveal.',
  sound:
    'Preview buzz, correct, incorrect, bell or celebrate after enabling sound on the TV. Accepted buzzes and judgments already play cues. Wager cues wait for revealWager.',
} satisfies Record<z.infer<typeof hostCommands>['type'], string>

const phases = {
  lobby:
    'Share the join link. Start on the host’s cue, even with no teams. Approve pending teams as they arrive.',
  round: 'Introduce the round. Use next to follow its navigation, or select an unused questionId.',
  board: 'Wait for a granted team to pick, or select an unused question from round.questions.',
  wager:
    'Ask teams to place wagers on their phones. Read responses[].wager, then lockWagers when ready.',
  selected: 'The question is staged. Use reveal when ready for timed responses.',
  question: 'For a legacy room paused here, use open and startTimer if the countdown is stopped.',
  open: 'Re-read state before closing or revealing. The last eligible text, choice or closest submission reveals all answers automatically. The last final submission enters private grading. Buzzes and whiteboards still need a host reveal.',
  buzzed:
    'Read activeBuzzer and hear or read its answer. Judge that team, then reopen after an incorrect answer if another team is eligible, or reveal the answer.',
  locked:
    'Responses are closed. Grade manual modes or use answer to reveal and trigger automatic scoring.',
  answer:
    'Recap the solution and scores. Finish grading and wager reveals, then use next to continue.',
  finished:
    'Announce final standings from teams, sorted by score. Equal scores share the position.',
} satisfies Record<Phase, string>

const modes = {
  buzz: 'Use activeBuzzer as the responding team. If buzzPhone is enabled, inspect its response. Otherwise obtain the spoken answer from a human or an audio-capable client before judging.',
  text: 'Read responses[].value and the private answer and alternatives. suggested is a hint. Judge each eligible submission.',
  choice: 'Players pick listed options. The reveal automatically grades submitted choices.',
  closest: 'Players enter numbers. The reveal ranks distance and applies the pack’s tie rules.',
  whiteboard:
    'Ready signals indicate participation. Ask a human to relay boards or use an explicitly available camera before judging.',
  wager:
    'Collect wagers before revealing the prompt. After play, grade submissions correct or incorrect, then revealWager once per approved team. Complete every reveal before advancing.',
} satisfies Record<Mode, string>

export function hostGuide(state: Snapshot, origin: string, teamLimit: number) {
  return {
    room: state.code,
    teamLimit,
    joinUrl: new URL('/play/' + state.code, origin).href,
    displayUrl: new URL('/display/' + state.code, origin).href,
    phase: state.phase,
    nextStep: phases[state.phase],
    currentModeAdvice: state.question ? modes[state.question.mode] : null,
    phases,
    modes,
    actions: hostActions,
    procedure:
      'Read get_game_state before acting and after each receipt. Use teams[].id and round.questions[].id from the latest state. Check question.scoring for pack-specific penalties, tie rules and wager limits. Respect solo eligibility. Keep unrevealed answers, wagers and submissions private. Poll at human pace while waiting for players. Adapt to human co-host actions.',
    example: { requestId: '74c14ce1-6868-4cfe-8aec-17b0a8317104', command: { type: 'start' } },
    retries:
      'Generate your own UUID for each intended action. Reuse that UUID only for an identical retry after a network failure. A rejected action also has a stored receipt. After correcting it, use a new UUID.',
  }
}
