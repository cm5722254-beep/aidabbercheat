# Changelog

All notable changes to **AI Dubber Studio** are documented in this file.

## [1.0.0] - 2026-12-20
### Added
- **Zero-Drop Transcription**: Ultra-sensitive Silero VAD + Voiced-Gap Recovery pass to capture short 1-word utterances and interjections.
- **Natural Human Khmer Dubbing**: Drama/Casual/Polite Khmer speaking styles, vocal emotion detection (`angry`, `excited`, `sad`, `urgent`, `neutral`), and expressive TTS pitch/rate/gain modulation.
- **Official Gemini API Key Manager**: Multi-key pool (`AQ.*` & `AIza*`), live quota/request counter, 1-click Google AI Studio button, Test Key verification, and automatic HTTP 429 failover.
- **Effects & Khmer Subtitles Studio**: Bundled Khmer fonts (`Battambang`, `Siemreap`, `Khmer NiDA`, `Moul`), subtitle presets, Logo/Watermark overlay, Sponsor Video & Green Screen chromakey, Anti-Copyright transforms, and Color Grading.
- **AI Poster Studio & Custom Poster Designer**: Gemini 3.5 Vector Studio (auto `1:1` HD logo) + Custom Poster Designer with 19,200+ combinable styles and live HD canvas export.
- **Export History Management**: Individual & Select All multi-delete, Clear All, and cloud sync.
- **Low-Spec PC Optimization**: Below-normal Windows process priority, safe CPU thread caps, streaming low-RAM audio timeline mixer, and Auto-Clean Temp + manual Cache Clear button.

### Fixed
- Replaced chunked `amix` + `-shortest` with sample-exact streaming WAV timeline mixing and explicit `-t` duration so exported videos never cut off early.
- Fixed Windows `libsndfile` `System error` on WAV read/write by using Python binary file handles and ensuring parent directories exist.
- Cleaned subtitle text (UTF-8 BOM + stripping stray symbols and non-Khmer foreign glyphs).
