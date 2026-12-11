import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Meal, Settings, getSettings, saveSettings, getAllMeals, addMeal, deleteMeal, deleteMealsByDate, updateGoals, Goals, getWaterIntake, setWaterIntake, DEFAULT_GOALS, DEFAULT_WATER_GOAL, resetToBasicSettings, revokeProStatus, migratePlaintextMeals } from '@/lib/db';
import { getUserProfile, saveUserProfile, UserProfile } from '@/lib/userProfile';
import { getBodyProfile, saveBodyProfile, BodyProfile, getAutoGoals, deleteBodyProfile } from '@/lib/bodyGoals';

import { getStreakData, updateStreak, StreakData, getCurrentChallenge, Challenge, getEarnedBadges, Badge, awardBadge, addXP, LevelUpResult, TempProUnlock, getTempProUnlocks, getXPData, XPData, getDailyChallenges, rollbackDailyXP, validateStreakFreshness } from '@/lib/streaks';
import { initEncryption } from '@/lib/crypto';
import { getEncryptedJSON, setEncryptedJSON, removeEncrypted, getEncrypted, setEncrypted, migrateAllToEncrypted } from '@/lib/encryptedStorage';
import { getProEntitlementState } from '@/lib/revenuecat';
import { EMPTY_ENTITLEMENT, resolveEffectivePro, nextPersistedProStatus, writeEntitlementCache, readEntitlementCache, resolveEntitlement, type EntitlementState } from '@/lib/entitlement';
import { addWater, type WaterUnit } from '@/lib/water';
import { todayKey } from '@/lib/date';
import { getDailyTotals, addTotals } from '@/lib/nutrition';
import { getGoalFeedback } from '@/lib/goalFeedback';
import { claimEarlyAccessPass, readEarlyAccessPass, type EarlyAccessPass } from '@/lib/earlyAccess';

type ToastVariant = 'primary' | 'success' | 'warning' | 'destructive' | 'challenge';

// One-shot flags so a goal message fires at most once per day. Kept in memory
// on purpose: they are transient UI state, not user data worth persisting.
const inMemoryGoalToastFlags = new Map<string, Record<string, boolean>>();

const getGoalToastFlags = (date: string): Record<string, boolean> => inMemoryGoalToastFlags.get(date) ?? {};

const setGoalToastFlag = (date: string, key: string) => {
  const flags = getGoalToastFlags(date);
  if (flags[key]) return;
  flags[key] = true;
  inMemoryGoalToastFlags.set(date, flags);
};


const DEFAULT_SETTINGS: Settings = {
  proStatus: false, darkMode: false, theme: 'default',
  goals: { ...DEFAULT_GOALS }, waterGoal: DEFAULT_WATER_GOAL, use24Hour: false, animationsEnabled: true, animationLevel: 'full',
};

const DEFAULT_STREAK: StreakData = { currentStreak: 0, longestStreak: 0, lastLogDate: null, streakHistory: [] };

const DEFAULT_CHALLENGE: Challenge = {
  id: '', name: '', title: '', description: '', target: 1, progress: 0, type: 'weekly', completed: false, startDate: '',
};

interface AppContextType {
  settings: Settings;
  meals: Meal[];
  isLoading: boolean;
  isPro: boolean;
  earlyAccessPass: EarlyAccessPass | null;
  claimEarlyAccess: () => Promise<void>;
  /** Where the current Pro answer came from: verified, cached (offline) or none. */
  entitlement: EntitlementState;
  refreshEntitlement: () => Promise<void>;
  hasProFeature: (featureId: string) => boolean;
  animationsEnabled: boolean;
  motionEnabled: boolean;
  animationLevel: 'full' | 'reduced' | 'off';
  userProfile: UserProfile | null;
  setUserName: (name: string) => Promise<void>;
  setUserAvatar: (avatar: string) => Promise<void>;
  bodyProfile: BodyProfile | null;
  updateBodyProfile: (profile: Partial<BodyProfile>) => void;
  streak: StreakData;
  currentChallenge: Challenge;
  badges: Badge[];
  refreshStreak: () => void;
  todayWater: number;
  incrementWater: (cups?: number) => Promise<void>;
  setDarkMode: (enabled: boolean) => void;
  setPro: (enabled: boolean) => void;
  setTheme: (theme: string) => void;
  setUse24Hour: (use24Hour: boolean) => void;
  setAnimationsEnabled: (enabled: boolean) => void;
  setAnimationLevel: (level: 'full' | 'reduced' | 'off') => void;
  setPersonalizedGoals: (enabled: boolean) => Promise<void>;
  updateUserGoals: (goals: Partial<Goals>) => Promise<void>;
  setWaterGoal: (glasses: number, unit?: WaterUnit) => Promise<void>;
  resetDailyData: () => Promise<void>;
  refreshMeals: () => Promise<void>;
  logMeal: (meal: Omit<Meal, 'id' | 'createdAt'>) => Promise<Meal>;
  removeMeal: (id: string) => Promise<void>;
  bottomToast: { open: boolean; message: string; variant: ToastVariant };
  showBottomToast: (message: string, variant?: ToastVariant) => void;
  hideBottomToast: () => void;
  // Level system
  xpData: XPData;
  tempProUnlocks: TempProUnlock[];
  levelUpPending: LevelUpResult | null;
  dismissLevelUp: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [bodyProfile, setBodyProfile] = useState<BodyProfile | null>(null);
  
  const [streak, setStreak] = useState<StreakData>(DEFAULT_STREAK);
  const [currentChallenge, setCurrentChallenge] = useState<Challenge>(DEFAULT_CHALLENGE);
  const [badges, setBadges] = useState<Badge[]>([]);
  const [xpData, setXpData] = useState<XPData>({ totalXP: 0, level: 1, xpToNextLevel: 100, currentLevelXP: 0 });
  const [tempProUnlocks, setTempProUnlocks] = useState<TempProUnlock[]>([]);
  const [levelUpQueue, setLevelUpQueue] = useState<LevelUpResult[]>([]);
  const levelUpPending = levelUpQueue[0] ?? null;

  const [entitlement, setEntitlement] = useState<EntitlementState>(EMPTY_ENTITLEMENT);
  const [earlyAccessPass, setEarlyAccessPass] = useState<EarlyAccessPass | null>(null);
  const earlyAccessRef = useRef<EarlyAccessPass | null>(null);

  const [bottomToast, setBottomToast] = useState<AppContextType['bottomToast']>({ open: false, message: '', variant: 'primary' });
  const toastQueueRef = useRef<Array<{ message: string; variant: ToastVariant }>>([]);

  const [today, setToday] = useState(todayKey);
  const [todayWater, setTodayWater] = useState(0);

  // Single entitlement abstraction. RevenueCat is authoritative when it can be
  // reached; otherwise the cached answer, and only then the locally persisted
  // flag, keep the app usable offline. Temporary level rewards unlock specific
  // features individually via hasProFeature() and never grant full Pro.
  const isPro = !!earlyAccessPass || resolveEffectivePro(entitlement, settings.proStatus);
  const hasProFeature = useCallback(
    (featureId: string) => isPro || tempProUnlocks.some(u => u.featureId === featureId),
    [isPro, tempProUnlocks],
  );


  // Migrate legacy boolean preference to tri-state level.
  const animationLevel: 'full' | 'reduced' | 'off' =
    settings.animationLevel ?? (settings.animationsEnabled === false ? 'off' : 'full');
  const animationsEnabled = animationLevel === 'full';
  const motionEnabled = animationLevel !== 'off';

  const dismissLevelUp = useCallback(() => setLevelUpQueue(q => q.slice(1)), []);

  // Periodically prune expired temp Pro unlocks so the UI stays accurate.
  useEffect(() => {
    const refresh = async () => {
      setToday(todayKey());
      setTempProUnlocks(await getTempProUnlocks());
      setStreak(await validateStreakFreshness());
    };
    const interval = window.setInterval(refresh, 60_000);
    const onVisible = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', onVisible); };
  }, []);

  // Re-read daily state on local midnight or foreground return, not just launch.
  useEffect(() => {
    const updateDay = () => setToday(todayKey());
    const nextMidnight = new Date();
    nextMidnight.setHours(24, 0, 0, 0);
    const timeout = window.setTimeout(updateDay, nextMidnight.getTime() - Date.now());
    document.addEventListener('visibilitychange', updateDay);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener('visibilitychange', updateDay);
    };
  }, [today]);

  useEffect(() => {
    if (isLoading) return;
    let cancelled = false;
    Promise.all([getWaterIntake(today), getCurrentChallenge(meals)]).then(([water, challenge]) => {
      if (cancelled) return;
      setTodayWater(water);
      setCurrentChallenge(challenge);
    }).catch(error => console.error('Failed to refresh daily data:', error));
    return () => { cancelled = true; };
  }, [today, isLoading]);

  // Sync animations preference to window for motion.ts + CSS
  useEffect(() => {
    (window as any).__melius_animations_enabled = animationsEnabled;
    (window as any).__melius_motion_enabled = motionEnabled;
    (window as any).__melius_animation_level = animationLevel;
    document.documentElement.setAttribute('data-animations-disabled', String(!animationsEnabled));
    document.documentElement.setAttribute('data-animation-level', animationLevel);
  }, [animationsEnabled, motionEnabled, animationLevel]);

  // ─── Async init ──────────────────────
  useEffect(() => {
    const init = async () => {
      try {
        await initEncryption();
        await migrateAllToEncrypted();
        await migratePlaintextMeals();
        
        const [s, profile, body, streakD, bdgs, allMeals, water, xp, unlocks, cachedEntitlement, pass] = await Promise.all([
          getSettings(),
          getUserProfile(),
          getBodyProfile(),
          validateStreakFreshness(),
          getEarnedBadges(),
          getAllMeals(),
          getWaterIntake(today),
          getXPData(),
          getTempProUnlocks(),
          readEntitlementCache(),
          readEarlyAccessPass(),
        ]);

        let activeSettings = s;

        setSettingsState(activeSettings);
        setUserProfile(profile);
        setBodyProfile(body);
        setXpData(xp);
        setTempProUnlocks(unlocks);
        setEntitlement(resolveEntitlement(null, cachedEntitlement));
        earlyAccessRef.current = pass;
        setEarlyAccessPass(pass);
        setStreak(streakD);
        setBadges(bdgs);
        setMeals(allMeals);
        setTodayWater(water);

        const updatedChallenge = await getCurrentChallenge(allMeals);
        setCurrentChallenge(updatedChallenge);

        // One-shot migration: reset all existing users back to Basic and clear
        // any Pro-only side-effects (theme, personalized goals + custom goals).
        const migrated = await getEncrypted('meliusme-pro-reset-v1.3');
        if (!migrated) {
          const updated = await resetToBasicSettings();
          await deleteBodyProfile();
          setBodyProfile(null);
          activeSettings = updated;
          setSettingsState(updated);
          await setEncrypted('meliusme-pro-reset-v1.3', 'true');
        }

        // Apply auto-generated goals if the user has them but settings.goals is missing protein/fiber/sugar
        const autoGoals = await getAutoGoals();
        if (activeSettings.personalizedGoals && autoGoals && autoGoals.acceptedAt) {
          const currentGoals = activeSettings.goals;
          const needsUpdate =
            !currentGoals.protein || !currentGoals.fiber || !currentGoals.sugar;
          if (needsUpdate) {
            const goalsUpdate: Partial<Goals> = {};
            if (!currentGoals.protein && autoGoals.protein) goalsUpdate.protein = autoGoals.protein;
            if (!currentGoals.fiber && autoGoals.fiber) goalsUpdate.fiber = autoGoals.fiber;
            if (!currentGoals.sugar && autoGoals.sugarLimit) goalsUpdate.sugar = autoGoals.sugarLimit;
            if (!currentGoals.calories && autoGoals.calories) goalsUpdate.calories = autoGoals.calories;
            if (Object.keys(goalsUpdate).length > 0) {
              const updatedSettings = await updateGoals(goalsUpdate);
              activeSettings = updatedSettings;
              setSettingsState(updatedSettings);
            }
          }
        }

      } catch (error) {
        console.error('Failed to initialize app:', error);
      } finally {
        setIsLoading(false);
      }
    };
    init();
  }, []);

  // Dark mode / theme effect
  useEffect(() => {
    const root = document.documentElement;
    if (settings.darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    root.classList.remove('theme-ocean', 'theme-sunset', 'theme-berry', 'theme-midnight', 'theme-cyber');
    if (isPro && settings.theme && settings.theme !== 'default') root.classList.add(`theme-${settings.theme}`);
  }, [settings.darkMode, settings.theme, isPro]);


  const refreshMeals = useCallback(async () => {
    const allMeals = await getAllMeals();
    setMeals(allMeals);
  }, []);

  const refreshStreak = useCallback(async () => {
    const [s, c, b] = await Promise.all([validateStreakFreshness(), getCurrentChallenge(), getEarnedBadges()]);
    setStreak(s);
    setCurrentChallenge(c);
    setBadges(b);
  }, []);

  const setUserName = useCallback(async (name: string) => {
    const updated = await saveUserProfile({ name });
    setUserProfile(updated);
  }, []);

  const setUserAvatar = useCallback(async (avatar: string) => {
    const updated = await saveUserProfile({ avatar });
    setUserProfile(updated);
  }, []);

  const updateBodyProfileCb = useCallback(async (profile: Partial<BodyProfile>) => {
    const updated = await saveBodyProfile(profile);
    setBodyProfile(updated);
  }, []);


  const setDarkMode = useCallback(async (enabled: boolean) => {
    const updated = await saveSettings({ darkMode: enabled });
    setSettingsState(updated);
  }, []);

  /**
   * Re-ask RevenueCat for the entitlement and reconcile the persisted flag.
   * Safe to call at any time: a failed check leaves current access untouched.
   */
  const refreshEntitlement = useCallback(async () => {
    if (earlyAccessRef.current) return;
    try {
      const state = await getProEntitlementState();
      // A pass may have been claimed while a remote request was in flight.
      if (earlyAccessRef.current) return;
      setEntitlement(state);
      const current = await getSettings();
      if (earlyAccessRef.current) return;
      const persisted = nextPersistedProStatus(state, current.proStatus);
      if (persisted !== current.proStatus) {
        const updated = persisted ? await saveSettings({ proStatus: true }) : await revokeProStatus();
        setSettingsState(updated);
      }
    } catch (error) {
      console.warn('[RevenueCat] Entitlement refresh failed:', error);
    }
  }, []);

  const claimEarlyAccess = useCallback(async () => {
    const pass = await claimEarlyAccessPass();
    // Expose access only after the encrypted write commits; never fake a purchase.
    earlyAccessRef.current = pass;
    setEarlyAccessPass(pass);
  }, []);

  // Remote verification starts only after local data and access checks are ready.
  // Keep reward expiry, streak freshness and encryption in the critical path.
  useEffect(() => {
    if (isLoading) return;
    void refreshEntitlement();
    const onVisible = () => { if (!document.hidden) void refreshEntitlement(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refreshEntitlement, isLoading]);

  const setPro = useCallback(async (enabled: boolean) => {
    // Keep the entitlement cache in step so a later offline launch agrees with
    // what the UI is showing right now.
    await writeEntitlementCache(enabled);
    setEntitlement({ active: enabled, source: 'verified', checkedAt: Date.now(), stale: false });
    if (!enabled) {
      // Turning Pro off must fully remove Pro-only state, including custom and personalized goals.
      const updated = await resetToBasicSettings();
      await deleteBodyProfile();
      setBodyProfile(null);
      setSettingsState(updated);
    } else {
      const updated = await saveSettings({ proStatus: enabled });
      setSettingsState(updated);
    }
  }, []);

  const setTheme = useCallback(async (theme: string) => {
    const updated = await saveSettings({ theme });
    setSettingsState(updated);
  }, []);

  const setUse24Hour = useCallback(async (use24Hour: boolean) => {
    const updated = await saveSettings({ use24Hour });
    setSettingsState(updated);
  }, []);

  const setAnimationsEnabled = useCallback(async (enabled: boolean) => {
    const updated = await saveSettings({
      animationsEnabled: enabled,
      animationLevel: enabled ? 'full' : 'off',
    });
    setSettingsState(updated);
  }, []);

  const setAnimationLevel = useCallback(async (level: 'full' | 'reduced' | 'off') => {
    const updated = await saveSettings({
      animationLevel: level,
      animationsEnabled: level !== 'off',
    });
    setSettingsState(updated);
  }, []);

  const setPersonalizedGoals = useCallback(async (enabled: boolean) => {
    const updated = await saveSettings({ personalizedGoals: enabled });
    setSettingsState(updated);
  }, []);

  const updateUserGoals = useCallback(async (goals: Partial<Goals>) => {
    const updated = await updateGoals(goals);
    setSettingsState(updated);
  }, []);

  const setWaterGoalCb = useCallback(async (glasses: number, unit?: WaterUnit) => {
    if (!Number.isFinite(glasses) || glasses <= 0) throw new Error('Enter a positive water goal.');
    const updated = await saveSettings({ waterGoal: glasses, ...(unit ? { waterUnit: unit } : {}) });
    setSettingsState(updated);
  }, []);

  const resetDailyData = useCallback(async () => {
    const todayStr = todayKey();
    // Do not clear visible state or reset rewards before deletion commits.
    await deleteMealsByDate(todayStr);
    await setWaterIntake(todayStr, 0);
    setTodayWater(0);
    const rolledBackXP = await rollbackDailyXP(todayStr, isPro);
    setXpData(rolledBackXP);

    // Daily challenge claims are encrypted at rest.
    await removeEncrypted(`melius-daily-xp-awarded-${todayStr}`);
    inMemoryGoalToastFlags.delete(todayStr);

    setMeals((prev) => prev.filter((m) => m.date !== todayStr));

    const remainingMeals = meals.filter(m => m.date !== todayStr);
    const updatedChallenge = await getCurrentChallenge(remainingMeals);
    setCurrentChallenge(updatedChallenge);
    setTempProUnlocks(await getTempProUnlocks());
  }, [isPro, meals]);


  const showBottomToast = useCallback((message: string, variant: ToastVariant = 'primary') => {
    setBottomToast((prev) => {
      if (prev.open) {
        toastQueueRef.current.push({ message, variant });
        return prev;
      }
      return { open: true, message, variant };
    });
  }, []);

  const hideBottomToast = useCallback(() => {
    setBottomToast(prev => ({ ...prev, open: false }));
    // Show next queued toast after a short delay for smooth stacking
    setTimeout(() => {
      const next = toastQueueRef.current.shift();
      if (next) {
        setBottomToast({ open: true, message: next.message, variant: next.variant });
      }
    }, 400);
  }, []);

  // ─── Daily challenge XP tracking ──────────────────────
  // Persistent across app reloads — sessionStorage would let users farm XP
  // by closing/reopening the app and re-claiming the same challenge.
  const getAwardedChallenges = useCallback(async (): Promise<Set<string>> => {
    const key = `melius-daily-xp-awarded-${today}`;
    return new Set(await getEncryptedJSON<string[]>(key, []));
  }, [today]);

  const markChallengeAwarded = useCallback(async (id: string) => {
    const key = `melius-daily-xp-awarded-${today}`;
    const awarded = await getAwardedChallenges();
    awarded.add(id);
    await setEncryptedJSON(key, [...awarded]);
  }, [today, getAwardedChallenges]);

  const checkAndAwardDailyChallengeXP = useCallback(async (
    mealTypes: string[], water: number, cals?: number, prot?: number
  ) => {
    const challenges = getDailyChallenges(mealTypes, water, settings.waterGoal, settings.goals, cals, prot);
    const awarded = await getAwardedChallenges();
    for (const c of challenges) {
      if (c.completed && !awarded.has(c.id)) {
        // Mark BEFORE awarding to prevent double-grants from concurrent calls.
        await markChallengeAwarded(c.id);
        awarded.add(c.id);
        const result = await addXP(c.xp, isPro, `challenge:${c.id}`);
        setXpData(result.xpData);
        if (result.leveledUp) {
          setLevelUpQueue(q => [...q, result]);
          if (result.reward) {
            setTempProUnlocks(await getTempProUnlocks());
          }
        }
        showBottomToast(`${c.title} — Complete! +${c.xp} XP`, 'challenge');
      }
    }
  }, [settings.waterGoal, settings.goals, isPro, getAwardedChallenges, markChallengeAwarded, showBottomToast]);

  const waterWritePending = useRef(false);
  const incrementWater = useCallback(async (cups = 1) => {
    if (waterWritePending.current) throw new Error('Water is still saving. Try again.');
    const newValue = addWater(todayWater, cups);
    waterWritePending.current = true;
    try { await setWaterIntake(today, newValue); } finally { waterWritePending.current = false; }
    setTodayWater(newValue);
    if (newValue >= settings.waterGoal) {
      const key = `water_complete_${today}`;
      const flags = getGoalToastFlags(today);
      if (!flags[key]) {
        setGoalToastFlag(today, key);
        showBottomToast('Water goal completed!', 'success');
      }
    }
    // Check daily challenges after water update
    const todayMealTypes = meals.filter(m => m.date === today).map(m => m.mealType);
    const todayTotals = getDailyTotals(meals, today);
    await checkAndAwardDailyChallengeXP(todayMealTypes, newValue, todayTotals.calories, todayTotals.protein);
    // Refresh the weekly challenge — water-based challenges (e.g. Hydration Hero)
    // depend on today's water count.
    const updatedChallenge = await getCurrentChallenge(meals);
    setCurrentChallenge(updatedChallenge);
  }, [todayWater, today, settings.waterGoal, showBottomToast, meals, checkAndAwardDailyChallengeXP]);

  const logMeal = useCallback(async (meal: Omit<Meal, 'id' | 'createdAt'>) => {
    const prevTotals = getDailyTotals(meals, meal.date);
    const newMeal = await addMeal(meal);
    const updatedMeals = [newMeal, ...meals];
    setMeals(updatedMeals);

    const updatedStreak = await updateStreak(meal.date);
    setStreak(updatedStreak);

    const updatedChallenge = await getCurrentChallenge(updatedMeals);
    setCurrentChallenge(updatedChallenge);

    const levelResult = await addXP(10, isPro, 'meal_log');
    setXpData(levelResult.xpData);
    if (levelResult.leveledUp) {
      setLevelUpQueue(q => [...q, levelResult]);
      if (levelResult.reward) {
        setTempProUnlocks(await getTempProUnlocks());
      }
    }

    const currentBadges = await getEarnedBadges();
    const earnedIds = new Set(currentBadges.map(b => b.id));
    let badgesChanged = false;
    if (!earnedIds.has('first_meal')) {
      await awardBadge('first_meal');
      badgesChanged = true;
    }

    const todayStr = todayKey();
    const todayMealCountBefore = meals.reduce((c, m) => c + (m.date === todayStr ? 1 : 0), 0);
    if (todayMealCountBefore >= 2 && !earnedIds.has('meals_3')) {
      await awardBadge('meals_3');
      badgesChanged = true;
    }
    if (badgesChanged) setBadges(await getEarnedBadges());

    showBottomToast('Meal logged!', 'primary');

    const nextTotals = addTotals(prevTotals, newMeal);

    const dateKey = meal.date;
    for (const feedback of getGoalFeedback(prevTotals, nextTotals, settings.goals, getGoalToastFlags(dateKey))) {
      setGoalToastFlag(dateKey, feedback.key);
      showBottomToast(feedback.message, feedback.variant);
    }


    // Check daily challenges after meal log
    const allMealTypes = updatedMeals.filter(m => m.date === today).map(m => m.mealType);
    await checkAndAwardDailyChallengeXP(allMealTypes, todayWater, nextTotals.calories, nextTotals.protein);

    return newMeal;
  }, [meals, settings.goals, showBottomToast, isPro, today, todayWater, checkAndAwardDailyChallengeXP]);

  const removeMeal = useCallback(async (id: string) => {
    await deleteMeal(id);
    setMeals((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const value = useMemo<AppContextType>(() => ({
    settings, meals, isLoading, isPro, earlyAccessPass, claimEarlyAccess, entitlement, refreshEntitlement, hasProFeature,
    animationsEnabled, motionEnabled, animationLevel,
    userProfile, setUserName, setUserAvatar,
    bodyProfile, updateBodyProfile: updateBodyProfileCb,
    streak, currentChallenge, badges, refreshStreak,
    todayWater, incrementWater,
    setDarkMode, setPro, setTheme, setUse24Hour,
    setAnimationsEnabled, setAnimationLevel,
    setPersonalizedGoals, updateUserGoals, setWaterGoal: setWaterGoalCb, resetDailyData,
    refreshMeals, logMeal, removeMeal,
    bottomToast, showBottomToast, hideBottomToast,
    xpData, tempProUnlocks, levelUpPending, dismissLevelUp,
  }), [
    settings, meals, isLoading, isPro, earlyAccessPass, claimEarlyAccess, entitlement, refreshEntitlement, hasProFeature,
    animationsEnabled, motionEnabled, animationLevel,
    userProfile, bodyProfile, streak, currentChallenge, badges,
    today, todayWater, bottomToast,
    xpData, tempProUnlocks, levelUpPending,
    setUserName, setUserAvatar, updateBodyProfileCb, refreshStreak,
    incrementWater,
    setDarkMode, setPro, setTheme, setUse24Hour,
    setAnimationsEnabled, setAnimationLevel, setPersonalizedGoals,
    updateUserGoals, setWaterGoalCb, resetDailyData,
    refreshMeals, logMeal, removeMeal,
    showBottomToast, hideBottomToast, dismissLevelUp,
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppProvider');
  return context;
}
