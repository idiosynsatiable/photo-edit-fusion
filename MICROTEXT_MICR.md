# Microtext and MICR reference workspace · 1.4.0 preview

Microtext controls set effective point size using the project's saved print PPI and the text layer's vertical scale. Fractional pixel sizes are supported. The proof modal compares actual project pixels enlarged 8× with a higher-resolution redraw of the same cropped canvas detail. The display is not calibrated to physical paper size. Fine-text export preflight reports physical size and remaining raster detail, with a warning for lossy JPEG output. PPI metadata alone cannot add resolution. Ordinary small type is not certified anti-counterfeit microprinting.

MICR is isolated in a separate workspace:
- Read scan: experimental local optical transcription against bundled reference forms. Reads require manual comparison with the original, including high-scoring reads. Ambiguous characters are shown as question marks. It is not magnetic-signal verification, account verification or bank certification.
- Design sample: fixed digit-reference artwork with prominent, permanent SPECIMEN / NOT FOR PAYMENT marks. No financial fields, editable payment lines or unmarked exports.
- Authorized issuance: a user-saved HTTPS shortcut to the user's bank or approved issuer. It does not connect to accounts, issue checks, send payment instructions or authenticate providers. Credentials belong on the provider's site. A real provider integration requires choosing a provider and its supported interface.

Uploaded scan bytes stay in component memory and are not added to the project or sent to a server. An explicit review-report export includes the recognized text, uncertainty details and SHA-256 fingerprint of the original upload. Treat such reports as sensitive if the scan contains financial data. Reference fonts are excluded from the general photo font catalog.

Font provenance:
- Nimra by Abdullah Arif, copyright 2018, SIL Open Font License 1.1. Source: https://github.com/aiaf/nimra. Original Nimra.glyphs blob 47343d224497263aaa4d22ba760fb021a7d20708 is included. Compiled as OpenType CFF with fontmake 3.12.2; original glyph forms are retained. Compiled SHA-256 b4e1964b7e24a6556fc91a4879da88bfb8e0c7e35d789ffc5b21cef6c2ee24d0. License in NIMRA-OFL.txt, copied into distributable font-licenses.
- CMC7 by Harold Lohner, 1998, public domain according to the author's bundled CMC7.txt notice, retained as CMC7-NOTICE.txt. Original package retrieved from https://dl.dafont.com/dl/?f=cmc7. The author explicitly describes a visual imitation, not a machine-certified production font; some glyphs are invented. Unmodified TTF SHA-256 f8cfd41e2b4fa9d92f9b42cea8b2ab472eceb57f2bd7e74a0fa275a190c5ad20.

No font-conformance or bank acceptance claim is made. Optical tests use fixed, clearly nonpayment digit specimens, blank/error cases, project-preservation checks and exported specimen-mark pixels. These tests do not establish accuracy across real banks, scanners, damaged documents, CMC-7 variants or printing hardware. CMC-7 support is particularly limited by the visual-reference font.

Validation includes point-size conversions, scale-aware preflight, project PPI serialization, safe issuer URLs, actual microtext proof rendering, reference optical reads, marked PNG exports, privacy/project isolation, responsive layout and production offline reference loading. Browser plugin not available; regular Playwright is used. Physical Samsung tests and real paper proofs remain outstanding.

