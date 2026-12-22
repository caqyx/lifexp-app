// Which achievements count as held on screen: the recorded ones, those the profile has
// already reached, and all of them for the admin, who tests what they unlock. Only what
// was really earned is ever recorded (features/shared/AchievementRecorder).
import { ACHIEVEMENT_IDS, achievementInput, heldNow } from '@/domain/achievements';
import type { Profile } from '@/domain/profile';
import { admin } from './admin';
import { account } from './session';

/** The signed-in account is the admin's: everything is open for testing. */
export function everythingOpen(): boolean {
  const { uid, isAdmin } = admin.value;
  return isAdmin === true && uid === account.value?.user.uid;
}

/** For the signed-in account's profile; pass the streak and today's points where they are known. */
export function heldAchievements(profile: Profile, days?: { streak: number; pointsToday: number }): readonly string[] {
  return everythingOpen() ? ACHIEVEMENT_IDS : heldNow(profile.achievements, achievementInput(profile, days));
}
