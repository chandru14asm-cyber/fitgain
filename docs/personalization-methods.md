# FitGain 2.0 personalization methods

Code: `src/core/personal/safety.ts`, `nutritionEngine.ts`, `workoutEngine.ts`, `src/core/seed/workoutTemplates.ts`.
All three engines are pure functions. They save nothing and activate nothing; the caller shows the result and asks the person before writing it. Results are estimates for healthy adults, not medical advice, not a prescription and not rehabilitation.

## Safety and eligibility (spec section 19)
`assessSafety(input)` returns `ok`, `limited` or `manual_only` separately for nutrition and workouts, with reasons in English and Tamil. `eligibility(input, scope)` is a thin wrapper. `checkGoals` finds blocked goals and conflicts, `decideProgression` gates making workouts harder, `checkWording` flags unsafe promises in generated text.

| Situation | Nutrition | Workout |
|---|---|---|
| Under 18 | manual only (formulas are for adults) | limited |
| Pregnant | manual only | manual only |
| Postpartum | manual only | limited |
| Eating-disorder history | manual only | limited |
| Under professional care | manual only | limited; manual only if restrictions are noted |
| Health condition / medication | limited | limited (conditions) |
| Injury or limitation | ok | limited |
| Age 65 or more | ok | limited |
| BMI under 18.5 | never a deficit; weight-loss goal blocked | ok |

Health answers count only after consent (`health.consentAt`). `limited` means: beginner level, at most 3 sessions a week, no running, surplus capped at 250 kcal, no progression. A calorie deficit needs: adult, no flags, primary goal weight management, BMI 23 or more. Weekly change is capped at 0.5 kg gain, and loss at the smaller of 0.5 kg and 0.5% of body weight. Pain stops progression; dizziness, chest pain or unusual breathlessness says stop and see a doctor. Missing sleep or soreness records never count as a problem.

## Nutrition (sections 7 and 8)
1. Resting energy: Mifflin-St Jeor (male +5, female -161, other -78 as the average).
2. TDEE = resting energy x activity factor (1.2, 1.375, 1.55, 1.725, 1.9). If activity is missing it is derived from workouts per week and declared.
3. Goal adjustment (primary goal decides; a secondary goal can add half of any extra surplus; deficits only from a primary weight-management goal):
   gain +15% (250 to 500 kcal), muscle +7% (100 to 300), strength +5% (100 to 250), weight management -10% (300 to 500, only if eligible, never below resting energy or 1500 / 1200 / 1350 kcal), everything else 0. Gain plus weight management is a declared conflict and stays at maintenance until chosen.
4. Protein: 1.6 g/kg for gain, muscle, strength, recomposition (Morton 2018; ISSN 2017: 1.4 to 2.0); 1.2 for endurance and weight management (ACSM/AND 2016: 1.2 to 2.0); 1.0 otherwise (ICMR-NIN RDA is 0.83). Vegan +10%. Above BMI 27, weight at BMI 27 is used (our own conservative choice).
5. Fat 25% of energy (20% if carbohydrate would fall under 130 g); WHO/FAO 2003 range 15 to 30%. Carbohydrate is the remainder.
6. Fibre 14 g per 1000 kcal (IOM 2005), upper value 1.3x.
7. Water about 35 ml/kg, +500 ml for endurance or 5+ workouts a week. Adjustable estimate.
8. Strength days: 2 to 3, capped by available days (WHO 2020: 2 or more).
9. Micronutrient reference values: ICMR-NIN 2020 RDA for adults (calcium, iron, zinc, magnesium, vitamin A, C, D, folate, B12), checked against the NIN 2020 summary table. "Other" sex uses the higher of the two. Potassium and sodium: WHO 2012. No other micronutrient numbers are provided.
10. Suggestions from real records (14+ days of weigh-ins and 7+ food days) are returned as `suggestion` and are never applied automatically.
Manual or professional targets bypass all calculation and are only flagged if unusual.

Sources: Mifflin 1990 Am J Clin Nutr 51:241; Morton 2018 Br J Sports Med 52:376; Jager 2017 JISSN 14:20; Thomas 2016 J Acad Nutr Diet 116:501; ICMR-NIN Nutrient Requirements for Indians 2020; WHO Expert Consultation, Lancet 2004;363:157; IOM DRI Macronutrients 2005; WHO TRS 916 (2003); WHO sodium and potassium guidelines 2012; WHO physical activity guidelines 2020; Watson 2015 Sleep 38:843.
Known limits: adult equations only; 7700 kcal per kg is a rough average; BMI is a rough guide (the Asian-Indian cut-off of 23 is used for deficits); no body-fat estimates are produced.

## Workouts (section 10)
Inputs: experience, goals, location, available days (rest days win), maximum minutes, preferred styles, enjoyed and avoided exercises, limitations, the equipment table and the exercise library. Output: a `WorkoutPlanVersion` (7 days) plus per-day details (equipment named with the person's actual weights, estimated minutes), progression strategy, recovery schedule, warnings and assumptions.
- Level comes from experience only, never from the goal; beginner gets 2 sets, 5 or fewer exercises, no barbell or pull-up work. Splits (upper/lower, push/pull/legs) need intermediate or above and enough days; otherwise full body.
- An exercise is used only if the active equipment covers it (`missingFor`, plus a machine or rack check for gym exercises).
- Limitation words (knee, shoulder, back, wrist, hip, ankle, neck, elbow) exclude exercises that load that area; unmatched text keeps the plan basic.
- Cardio: walk-jog intervals for beginners, easy run for intermediate and above (never when limited or knee/ankle/hip limitation), walking otherwise; mobility days for mobility and flexibility goals.
- Sessions are trimmed (fewer exercises, then fewer sets) to the time limit.
- Appended library exercises (bands, kettlebell, pull-up bar, barbell, gym machines, lunges, side plank, cardio, stretching) are original text instructions; no diagrams or video yet.
