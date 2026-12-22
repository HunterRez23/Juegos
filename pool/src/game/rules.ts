import {
  BallGroup,
  BallState,
  PoolVariant,
  ShotTelemetry,
  TurnOutcome,
} from './types';

export function getBallGroup(id: number): BallGroup {
  if (id >= 1 && id <= 7) return 'solids';
  if (id >= 9 && id <= 15) return 'stripes';
  return null;
}

export function getLowestRemainingBallId(balls: BallState[]): number | null {
  let lowest: number | null = null;
  for (const b of balls) {
    if (b.id === 0 || b.pocketed || b.dropping) continue;
    if (lowest === null || b.id < lowest) lowest = b.id;
  }
  return lowest;
}

export function countRemainingInGroup(balls: BallState[], group: Exclude<BallGroup, null>): number {
  let count = 0;
  for (const b of balls) {
    if (b.pocketed || b.dropping) continue;
    if (getBallGroup(b.id) === group) count += 1;
  }
  return count;
}

export function isPlayerOnEightBall(balls: BallState[], group: BallGroup): boolean {
  if (!group) return false;
  return countRemainingInGroup(balls, group) === 0;
}

/**
 * Returns the exact list of ball IDs that are legal as the FIRST ball contacted by the cue ball.
 */
export function getLegalTargetIds(
  balls: BallState[],
  variant: PoolVariant,
  currentPlayer: 1 | 2,
  groups: [BallGroup, BallGroup],
  isBreakShot: boolean,
): number[] {
  const active = balls.filter((b) => b.id !== 0 && !b.pocketed && !b.dropping);

  if (variant === '9ball') {
    const lowest = getLowestRemainingBallId(balls);
    return lowest !== null ? [lowest] : [];
  }

  // 8-Ball
  if (isBreakShot) {
    return active.map((b) => b.id);
  }

  const myGroup = groups[currentPlayer - 1];
  if (!myGroup) {
    // Open table: any solid or stripe (1..7, 9..15), NOT the 8-ball first
    return active.filter((b) => b.id !== 8).map((b) => b.id);
  }

  const remainingMine = active.filter((b) => getBallGroup(b.id) === myGroup);
  if (remainingMine.length === 0) {
    return active.some((b) => b.id === 8) ? [8] : [];
  }
  return remainingMine.map((b) => b.id);
}

/**
 * Evaluates official 8-Ball or 9-Ball turn outcomes from a completed shot's telemetry.
 */
export function evaluateTurnOutcome(params: {
  balls: BallState[];
  variant: PoolVariant;
  currentPlayer: 1 | 2;
  groups: [BallGroup, BallGroup];
  isBreakShot: boolean;
  calledPocketId: number | null;
  legalTargetsAtShotStart: number[];
  wasOnEightBallAtStart: boolean;
  telemetry: ShotTelemetry;
  playerNames: [string, string];
}): TurnOutcome {
  const {
    balls,
    variant,
    currentPlayer,
    groups,
    isBreakShot,
    calledPocketId,
    legalTargetsAtShotStart,
    wasOnEightBallAtStart,
    telemetry,
    playerNames,
  } = params;

  const opponent: 1 | 2 = currentPlayer === 1 ? 2 : 1;
  const curName = playerNames[currentPlayer - 1];
  const oppName = playerNames[opponent - 1];
  const nextGroups: [BallGroup, BallGroup] = [...groups];

  // Common foul checks
  let foul = false;
  let foulReason: string | null = null;

  if (telemetry.cueBallScratched) {
    foul = true;
    foulReason = 'Scratch — cue ball pocketed';
  } else if (telemetry.firstContactBallId === null) {
    foul = true;
    foulReason = 'No object ball contacted';
  } else if (!legalTargetsAtShotStart.includes(telemetry.firstContactBallId)) {
    foul = true;
    foulReason =
      variant === '9ball'
        ? `Must hit lowest ball (#${legalTargetsAtShotStart[0]}) first`
        : `Hit wrong ball (#${telemetry.firstContactBallId}) first`;
  } else if (telemetry.pocketedIds.length === 0 && !telemetry.railHitAfterContact) {
    foul = true;
    foulReason = 'No ball pocketed or driven to a rail';
  }

  // ==========================
  // 9-BALL RULES
  // ==========================
  if (variant === '9ball') {
    const ninePocketed = telemetry.pocketedIds.includes(9);

    if (ninePocketed && !foul) {
      return {
        nextPlayer: currentPlayer,
        keepTurn: false,
        foul: false,
        foulReason: null,
        ballInHand: false,
        behindHeadString: false,
        assignedGroups: [null, null],
        winner: currentPlayer,
        winReason: isBreakShot
          ? `${curName} snapped the 9-Ball on the break!`
          : `${curName} legally pocketed the 9-Ball!`,
        headline: `${curName} Wins 9-Ball!`,
        respottedBalls: [],
      };
    }

    if (foul) {
      // In 9-Ball, if the 9-ball is pocketed on a foul, it gets respotted on the foot spot!
      const respottedBalls = ninePocketed ? [9] : [];
      return {
        nextPlayer: opponent,
        keepTurn: false,
        foul: true,
        foulReason,
        ballInHand: true,
        behindHeadString: false,
        assignedGroups: [null, null],
        winner: null,
        winReason: null,
        headline: `Foul (${foulReason}) · ${oppName} Ball-in-Hand`,
        respottedBalls,
      };
    }

    const pottedAny = telemetry.pocketedIds.length > 0;
    const nextLowest = getLowestRemainingBallId(balls);
    return {
      nextPlayer: pottedAny ? currentPlayer : opponent,
      keepTurn: pottedAny,
      foul: false,
      foulReason: null,
      ballInHand: false,
      behindHeadString: false,
      assignedGroups: [null, null],
      winner: null,
      winReason: null,
      headline: pottedAny
        ? `${curName} pocketed #${telemetry.pocketedIds.join(', #')} · Next target #${nextLowest}`
        : `${oppName}'s turn · Target #${nextLowest}`,
      respottedBalls: [],
    };
  }

  // ==========================
  // 8-BALL RULES
  // ==========================
  const eightPocketedDetail = telemetry.pocketedDetails.find((d) => d.ballId === 8);
  const eightPocketed = Boolean(eightPocketedDetail);

  // Special case: 8-Ball pocketed on the break!
  if (isBreakShot && eightPocketed) {
    if (!foul) {
      return {
        nextPlayer: currentPlayer,
        keepTurn: false,
        foul: false,
        foulReason: null,
        ballInHand: false,
        behindHeadString: false,
        assignedGroups: nextGroups,
        winner: currentPlayer,
        winReason: `${curName} sank the 8-Ball on a clean break!`,
        headline: `${curName} Wins on the Break!`,
        respottedBalls: [],
      };
    }
    // Scratch + 8-ball on break -> opponent wins (or respot; standard bar/league rule: scratch on 8 loses)
    return {
      nextPlayer: opponent,
      keepTurn: false,
      foul: true,
      foulReason: 'Scratched while pocketing the 8-Ball',
      ballInHand: false,
      behindHeadString: false,
      assignedGroups: nextGroups,
      winner: opponent,
      winReason: `${curName} scratched while pocketing the 8-Ball`,
      headline: `${oppName} Wins!`,
      respottedBalls: [],
    };
  }

  // 8-Ball pocketed during normal play
  if (eightPocketed) {
    if (!wasOnEightBallAtStart) {
      return {
        nextPlayer: opponent,
        keepTurn: false,
        foul: true,
        foulReason: '8-Ball pocketed early',
        ballInHand: false,
        behindHeadString: false,
        assignedGroups: nextGroups,
        winner: opponent,
        winReason: `${curName} pocketed the 8-Ball before clearing their group`,
        headline: `Early 8-Ball · ${oppName} Wins!`,
        respottedBalls: [],
      };
    }

    if (foul) {
      return {
        nextPlayer: opponent,
        keepTurn: false,
        foul: true,
        foulReason: foulReason ?? 'Foul on the 8-Ball',
        ballInHand: false,
        behindHeadString: false,
        assignedGroups: nextGroups,
        winner: opponent,
        winReason: `${curName} fouled on the 8-Ball shot`,
        headline: `Foul on 8-Ball · ${oppName} Wins!`,
        respottedBalls: [],
      };
    }

    if (
      calledPocketId !== null &&
      eightPocketedDetail &&
      eightPocketedDetail.pocketId !== calledPocketId
    ) {
      return {
        nextPlayer: opponent,
        keepTurn: false,
        foul: true,
        foulReason: '8-Ball dropped in wrong pocket',
        ballInHand: false,
        behindHeadString: false,
        assignedGroups: nextGroups,
        winner: opponent,
        winReason: `${curName} sank the 8-Ball in an uncalled pocket`,
        headline: `Wrong Pocket · ${oppName} Wins!`,
        respottedBalls: [],
      };
    }

    return {
      nextPlayer: currentPlayer,
      keepTurn: false,
      foul: false,
      foulReason: null,
      ballInHand: false,
      behindHeadString: false,
      assignedGroups: nextGroups,
      winner: currentPlayer,
      winReason: `${curName} cleared their suit and sank the 8-Ball cleanly!`,
      headline: `${curName} Wins 8-Ball!`,
      respottedBalls: [],
    };
  }

  // Standard 8-Ball foul (non-8-ball shot)
  if (foul) {
    return {
      nextPlayer: opponent,
      keepTurn: false,
      foul: true,
      foulReason,
      ballInHand: true,
      behindHeadString: isBreakShot, // Break scratch plays behind the head string (kitchen)
      assignedGroups: nextGroups,
      winner: null,
      winReason: null,
      headline: `Foul (${foulReason}) · ${oppName} Ball-in-Hand`,
      respottedBalls: [],
    };
  }

  // Legal non-8-ball shot
  const pottedNonEight = telemetry.pocketedIds.filter((id) => id !== 8);

  // Break shot keeps table OPEN even if balls drop; shooter keeps turn if any ball dropped!
  if (isBreakShot) {
    const keepTurn = pottedNonEight.length > 0;
    return {
      nextPlayer: keepTurn ? currentPlayer : opponent,
      keepTurn,
      foul: false,
      foulReason: null,
      ballInHand: false,
      behindHeadString: false,
      assignedGroups: [null, null],
      winner: null,
      winReason: null,
      headline: keepTurn
        ? `Clean break! ${curName} potted #${pottedNonEight.join(', #')} · Table Open`
        : `Clean break · ${oppName}'s turn (Open Table)`,
      respottedBalls: [],
    };
  }

  // Open Table -> assign groups based on the first ball legally pocketed
  if (nextGroups[0] === null && pottedNonEight.length > 0) {
    const assigned = getBallGroup(pottedNonEight[0]);
    if (assigned) {
      const other: Exclude<BallGroup, null> = assigned === 'solids' ? 'stripes' : 'solids';
      nextGroups[currentPlayer - 1] = assigned;
      nextGroups[opponent - 1] = other;
      const suitLabel = assigned === 'solids' ? 'Solids (1–7)' : 'Stripes (9–15)';
      return {
        nextPlayer: currentPlayer,
        keepTurn: true,
        foul: false,
        foulReason: null,
        ballInHand: false,
        behindHeadString: false,
        assignedGroups: nextGroups,
        winner: null,
        winReason: null,
        headline: `${curName} claims ${suitLabel}! Shoot again.`,
        respottedBalls: [],
      };
    }
  }

  // Assigned table: shooter keeps turn only if they legally pocketed at least one of their own group
  const myGroup = nextGroups[currentPlayer - 1];
  const pottedOwn = myGroup
    ? pottedNonEight.filter((id) => getBallGroup(id) === myGroup)
    : pottedNonEight;

  const keepTurn = pottedOwn.length > 0;
  return {
    nextPlayer: keepTurn ? currentPlayer : opponent,
    keepTurn,
    foul: false,
    foulReason: null,
    ballInHand: false,
    behindHeadString: false,
    assignedGroups: nextGroups,
    winner: null,
    winReason: null,
    headline: keepTurn
      ? `${curName} sank #${pottedOwn.join(', #')} · Shoot again`
      : `${oppName}'s turn`,
    respottedBalls: [],
  };
}
