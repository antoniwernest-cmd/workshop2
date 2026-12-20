# Digraph Sound Shifter

Open `index.html`. Each new round contains **15 different words** from **130 practice cards using 65 familiar words**. Each word has two short sentence contexts. The bank includes consonant digraphs, ew, ay, ea, oa, and both common ow and oo sounds. The single-syllable words have three to five letters and familiar meanings. Each has a 3D picture. Contexts use short sentences such as “Ben is a ___.” and “I can say ___.”

The student reads the large word before its picture is shown. Move **each** sound shifter to the right twice and let both recordings finish. A tap, short drag, cancelled drag, interrupted recording or repeated key held down does not complete a sound. Right Arrow, Enter and Space provide keyboard access. Each shifter starts teal, changes to gold for its first sound and orange for its second. Later practice uses another colour. Stopped recordings return to the last earned colour.

Words with multiple taught sounds have separate shifters. **Chain** has ch and ai; **beach** has ea and ch. Both shifters must reach 2/2 before the picture appears. The active set avoids ph, r-controlled air and irregular ea examples. The ai/ay recording was replaced with a new isolated **ay** sound. Whole words and answers remain silent.

When the picture is revealed, the ready spinning lock appears. **Lock & save** commits the answer and opens the next question. Future questions stay disabled. Saved questions retain their orange gem/tick and can be revisited. Shuffle can choose a new set before work begins; after a round starts, students finish the assessment and call the teacher before starting again.

Saving the 15th word opens the **15-item cloze assessment** using those same words. The three pages contain six, six and three sentences. Each page has one extra tile. Drag, tap or use the keyboard to place a word in each gap. Pupils can move and swap placed tiles. Filling all gaps enables Lock & save. The teacher report shows marks, and the final cloze save opens **Call your teacher**.

Teacher code **259** opens free preview navigation, optional directions, PDF downloads, CSV progress and the new-round action. Finish preview returns to the first unfinished required page. Voice directions start disabled and read only the directions. The teacher checks the work before starting a new round.

Downloads use the actual round's words and responses:

- Student assessment PDF. Three pages for a new round, with six, six and three cloze items, mixed word banks, name and date fields, page marks and support notes. Each bank card has a two-step shifter for each taught sound. Trace the teal knob to gold 1 and orange 2, saying only the sound. Mark both positions on screen or on paper. The HTML activity records completed playback.
- Teacher key PDF. Expected words and complete sentences for the selected round. Award one mark per taught word. The teacher can accept suitable alternatives.
- Detailed report PDF. Includes the round score, a teacher final-score field, original sentences, student responses, expected words, per-item marks and sound and word-save records. New rounds score out of 15.

Earlier cloze answers and reports keep their original 30-word round. When a pupil has only done word work in a 30-word round, the first 15 words open the shorter cloze. Progress beyond word 15 carries into the next round. The report-round selector provides earlier completed rounds. IndexedDB stores work with local storage as a fallback. Twenty picture IDs save separately.

Printing a current word or cloze page keeps it on one printed page. The same module is included in All Adventures / Word & Reading Skills, the current Story Workshop and its runtime mirror.

Artwork was generated with built-in imagegen. Final pictures are in `assets/pictures/`. The original prompt sets, atlases, crop boundaries and generation paths are retained in `.build/digraph-shifter-dec15/` and `.build/digraph-shifter-dec16/`, plus `.build/digraph-shifter-emerging-dec16/` in the workspace. Audio build settings, the pronunciation review and browser/PDF verification are in `.build/digraph-shifter-dec16/`. No external audio or images are needed at runtime.

The ow sound in cow, owl and down uses a corrected single blended /aʊ/ recording (December 16). The speech engine previously split raw IPA a+ʊ into two vowels. Explicit native SAPI aw produces one diphthong. All twelve active sound families were checked through emitted phoneme events; the other eleven match and retain their recordings. Audio URLs have a revision tag to avoid the older cached file. Saved listening counts and answers are preserved. Evidence: `.build/digraph-ow-fix-dec16/`.
