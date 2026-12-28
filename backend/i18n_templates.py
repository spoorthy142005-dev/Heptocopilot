"""Offline multi-language clinical report templates for HepatoCopilot.

Supports English (en), Hindi (hi), Kannada (kn), Telugu (te), and Tamil (ta)
with 100% localized clinical pathways, liver reserve descriptions, risk tiers,
guideline citation summaries, and patient-friendly explanations.
"""

from __future__ import annotations

from typing import Dict

LANGUAGE_NAMES: Dict[str, str] = {
    "en": "English",
    "hi": "हिन्दी (Hindi)",
    "kn": "ಕನ್ನಡ (Kannada)",
    "te": "తెలుగు (Telugu)",
    "ta": "தமிழ் (Tamil)",
}

SUPPORTED_LANGUAGES = ("en", "hi", "kn", "te", "ta")


def normalize_language(lang: str | None) -> str:
    """Normalize language codes or display names to en | hi | kn | te | ta."""
    if not lang:
        return "en"
    raw = str(lang).strip().lower()
    aliases = {
        "en": "en", "english": "en", "en-us": "en", "en-in": "en",
        "hi": "hi", "hindi": "hi", "हिन्दी": "hi", "हिंदी": "hi",
        "kn": "kn", "kannada": "kn", "ಕನ್ನಡ": "kn",
        "te": "te", "telugu": "te", "తెలుగు": "te",
        "ta": "ta", "tamil": "ta", "தமிழ்": "ta",
    }
    return aliases.get(raw, "en")


# Localized clinical phrases keyed by language -> category -> key
LOCALIZED_PHRASES: Dict[str, Dict[str, Dict[str, str]]] = {
    "hi": {
        "risk_tier": {
            "Low Risk": "कम जोखिम",
            "Intermediate Risk": "मध्यम जोखिम",
            "High Risk": "उच्च जोखिम",
        },
        "albi": {
            "1": "ग्रेड 1 (अच्छा यकृत कार्य)",
            "2": "ग्रेड 2 (मध्यम यकृत कार्य)",
            "3": "ग्रेड 3 (कमजोर यकृत कार्य)",
        },
        "cp": {
            "A": "श्रेणी A (संतुलित कार्य)",
            "B": "श्रेणी B (मध्यम कमी)",
            "C": "श्रेणी C (गंभीर कमी)",
        },
        "pathway": {
            "0/A": "उपचारात्मक चिकित्सा (सर्जरी / एब्लेशन / ट्रांसप्लांट)",
            "B": "स्थानीय क्षेत्रीय चिकित्सा (TACE / TARE)",
            "C": "प्रथम-पंक्ति प्रणालीगत इम्यूनोथेरेपी",
            "D": "सर्वोत्तम सहायक एवं उपशामक देखभाल",
        },
        "primary_rec": {
            "0/A": "आंशिक यकृत उच्छेदन (Resection) या थर्मल एब्लेशन (MWA)",
            "B": "ट्रांसआर्टेरियल कीमोएम्बोलाइजेशन (DEB-TACE) या चयनात्मक TARE",
            "C": "एटेज़ोलिज़ुमैब (1200 mg) + बेवासिज़ुमैब (15 mg/kg) हर 3 सप्ताह",
            "D": "लक्षण नियंत्रण, जलोदर प्रबंधन एवं उपशामक सहायता",
        },
        "cite_summary": {
            "AASLD": "सिरोसिस रोगियों में हर 6 माह में अल्ट्रासाउंड व AFP जांच की सिफारिश की जाती है; AFP >200 ng/mL होने पर HCC की उच्च संभावना होती है।",
            "EASL": "उन्नत HCC और संरक्षित यकृत कार्य (Child-Pugh A/B) में प्रणालीगत इम्यूनोथेरेपी व मध्यवर्ती अवस्था में TACE अनुशंसित है।",
            "LI-RADS": "≥20 mm के घाव जिनमें धमनीय हाइपरएन्हांसमेंट (APHE) व वॉशआउट हो, उन्हें LR-5 (निश्चित HCC) माना जाता है।",
            "AJCC": "ट्यूमर का आकार, बहु-गांठों की संख्या और सूक्ष्म संवहनी आक्रमण (MVI) पुनरावृत्ति जोखिम को निर्धारित करते हैं।",
        },
    },
    "kn": {
        "risk_tier": {
            "Low Risk": "ಕಡಿಮೆ ಅಪಾಯ",
            "Intermediate Risk": "ಮಧ್ಯಮ ಅಪಾಯ",
            "High Risk": "ಹೆಚ್ಚಿನ ಅಪಾಯ",
        },
        "albi": {
            "1": "ಶ್ರೇಣಿ 1 (ಉತ್ತಮ ಯಕೃತ್ತಿನ ಕಾರ್ಯ)",
            "2": "ಶ್ರೇಣಿ 2 (ಮಧ್ಯಮ ಯಕೃತ್ತಿನ ಕಾರ್ಯ)",
            "3": "ಶ್ರೇಣಿ 3 (ದುರ್ಬಲ ಯಕೃತ್ತಿನ ಕಾರ್ಯ)",
        },
        "cp": {
            "A": "ವರ್ಗ A (ಸಮತೋಲಿತ ಯಕೃತ್ತು)",
            "B": "ವರ್ಗ B (ಮಧ್ಯಮ ಕೊರತೆ)",
            "C": "ವರ್ಗ C (ತೀವ್ರ ಕೊರತೆ)",
        },
        "pathway": {
            "0/A": "ಗುಣಪಡಿಸುವ ಚಿಕಿತ್ಸೆ (ಶಸ್ತ್ರಚಿಕಿತ್ಸೆ / ಅಬ್ಲೇಶನ್ / ಕಸಿ)",
            "B": "ಸ್ಥಳೀಯ ಚಿಕಿತ್ಸೆ (TACE / TARE)",
            "C": "ಮೊದಲ ಹಂತದ ಇಮ್ಯುನೊಥೆರಪಿ",
            "D": "ಸಹಾಯಕ ಮತ್ತು ಉಪಶಾಮಕ ಆರೈಕೆ",
        },
        "primary_rec": {
            "0/A": "ಭಾಗಶಃ ಯಕೃತ್ತಿನ ಶಸ್ತ್ರಚಿಕಿತ್ಸೆ (Resection) ಅಥವಾ ಮೈಕ್ರೋವೇವ್ ಅಬ್ಲೇಶನ್ (MWA)",
            "B": "ಟ್ರಾನ್ಸ್‌ಆರ್ಟೀರಿಯಲ್ ಕೀಮೋಎಂಬೋಲೈಸೇಶನ್ (DEB-TACE) ಅಥವಾ TARE",
            "C": "ಅಟೆಜೊಲಿಜುಮಾಬ್ (1200 mg) + ಬೆವಾಸಿಜುಮಾಬ್ (15 mg/kg)",
            "D": "ಲಕ್ಷಣ ನಿಯಂತ್ರಣ, ದ್ರವ ನಿರ್ವಹಣೆ ಮತ್ತು ಉಪಶಾಮಕ ಬೆಂಬಲ",
        },
        "cite_summary": {
            "AASLD": "ಸಿರೋಸಿಸ್ ರೋಗಿಗಳಿಗೆ ಪ್ರತಿ 6 ತಿಂಗಳಿಗೊಮ್ಮೆ ಅಲ್ಟ್ರಾಸೌಂಡ್ ಮತ್ತು AFP ಪರೀಕ್ಷೆ ಶಿಫಾರಸು ಮಾಡಲಾಗಿದೆ; AFP >200 ng/mL ಹೆಚ್ಚಿನ HCC ಸಾಧ್ಯತೆ ಸೂಚಿಸುತ್ತದೆ.",
            "EASL": "ಮಧ್ಯಮ ಹಂತದ HCC ಗೆ TACE ಮತ್ತು ಮುಂದುವರಿದ ಹಂತಕ್ಕೆ (Child-Pugh A/B) ಇಮ್ಯುನೊಥೆರಪಿ ಸೂಕ್ತವಾಗಿದೆ.",
            "LI-RADS": "≥20 mm ಗಾತ್ರದ, APHE ಮತ್ತು ವಾಶ್‌ಔಟ್ ಹೊಂದಿರುವ ಗಡ್ಡೆಯನ್ನು LR-5 (ಖಚಿತ HCC) ಎಂದು ವರ್ಗೀಕರಿಸಲಾಗುತ್ತದೆ.",
            "AJCC": "ಗಡ್ಡೆಯ ಗಾತ್ರ, ಸಂಖ್ಯೆ ಮತ್ತು ರಕ್ತನಾಳ ವ್ಯಾಪ್ತಿ (MVI) ಮರುಕಳಿಸುವ ಅಪಾಯವನ್ನು ನಿರ್ಧರಿಸುತ್ತವೆ.",
        },
    },
    "te": {
        "risk_tier": {
            "Low Risk": "తక్కువ రిస్క్",
            "Intermediate Risk": "మధ్యస్థ రిస్క్",
            "High Risk": "అధిక రిస్క్",
        },
        "albi": {
            "1": "గ్రేడ్ 1 (మంచి కాలేయ పనితీరు)",
            "2": "గ్రేడ్ 2 (మధ్యస్థ కాలేయ పనితీరు)",
            "3": "గ్రేడ్ 3 (బలహీన కాలేయ పనితీరు)",
        },
        "cp": {
            "A": "క్లాస్ A (సమతుల్య పనితీరు)",
            "B": "క్లాస్ B (మధ్యస్థ లోపం)",
            "C": "క్లాస్ C (తీవ్ర లోపం)",
        },
        "pathway": {
            "0/A": "నివారణ చికిత్స (శస్త్రచికిత్స / అబ్లేషన్ / మార్పిడి)",
            "B": "స్థానిక చికిత్స (TACE / TARE)",
            "C": "మొదటి-లైన్ ఇమ్యునోథెరపీ",
            "D": "సహాయక మరియు ఉపశమన సంరక్షణ",
        },
        "primary_rec": {
            "0/A": "పాక్షిక కాలేయ తొలగింపు (Resection) లేదా మైక్రోవేవ్ అబ్లేషన్ (MWA)",
            "B": "ట్రాన్స్‌ఆర్టీరియల్ కీమోఎంబోలైజేషన్ (DEB-TACE) లేదా TARE",
            "C": "అటెజోలిజుమాబ్ (1200 mg) + బెవాసిజుమాబ్ (15 mg/kg)",
            "D": "లక్షణాల నియంత్రణ మరియు ఉపశమన సంరక్షణ",
        },
        "cite_summary": {
            "AASLD": "సిరోసిస్ రోగులకు ప్రతి 6 నెలలకు అల్ట్రాసౌండ్ మరియు AFP పరీక్ష సిఫార్సు చేయబడింది; AFP >200 ng/mL అధిక HCC సంభావ్యతను సూచిస్తుంది.",
            "EASL": "మధ్యస్థ దశ HCC కి TACE మరియు అధునాతన దశకు ఇమ్యునోథెరపీ సిఫార్సు చేయబడింది.",
            "LI-RADS": "≥20 mm గల APHE మరియు వాష్‌అవుట్ కలిగిన గాయాన్ని LR-5 (నిర్ధారిత HCC) గా వర్గీకరిస్తారు.",
            "AJCC": "కణితి పరిమాణం మరియు సూక్ష్మ రక్తనాళ వ్యాప్తి (MVI) పునరావృత ప్రమాదాన్ని నిర్ణయిస్తాయి.",
        },
    },
    "ta": {
        "risk_tier": {
            "Low Risk": "குறைந்த ஆபத்து",
            "Intermediate Risk": "நடுத்தர ஆபத்து",
            "High Risk": "அதிக ஆபத்து",
        },
        "albi": {
            "1": "தரம் 1 (நல்ல கல்லீரல் செயல்பாடு)",
            "2": "தரம் 2 (நடுத்தர கல்லீரல் செயல்பாடு)",
            "3": "தரம் 3 (பலவீனமான கல்லீரல் செயல்பாடு)",
        },
        "cp": {
            "A": "வகுப்பு A (சமநிலை செயல்பாடு)",
            "B": "வகுப்பு B (நடுத்தர குறைபாடு)",
            "C": "வகுப்பு C (கடுமையான குறைபாடு)",
        },
        "pathway": {
            "0/A": "குணப்படுத்தும் சிகிச்சை (அறுவை / அப்லேஷன் / மாற்று)",
            "B": "உள்ளூர் சிகிச்சை (TACE / TARE)",
            "C": "முதல்-நிலை நோயெதிர்ப்பு சிகிச்சை",
            "D": "ஆதரவு மற்றும் நிவாரண பராமரிப்பு",
        },
        "primary_rec": {
            "0/A": "பகுதி கல்லீரல் நீக்கம் (Resection) அல்லது அப்லேஷன் (MWA)",
            "B": "DEB-TACE அல்லது தேர்ந்தெடுக்கப்பட்ட TARE",
            "C": "அடெசோலிசுமாப் (1200 mg) + பெவாசிசுமாப் (15 mg/kg)",
            "D": "அறிகுறி கட்டுப்பாடு மற்றும் நிவாரண பராமரிப்பு",
        },
        "cite_summary": {
            "AASLD": "சிரோசிஸ் நோயாளிகளுக்கு 6 மாதங்களுக்கு ஒருமுறை அல்ட்ராசவுண்ட் மற்றும் AFP பரிசோதனை பரிந்துரைக்கப்படுகிறது.",
            "EASL": "நடுத்தர நிலை HCC க்கு TACE மற்றும் மேம்பட்ட நிலைக்கு நோயெதிர்ப்பு சிகிச்சை பரிந்துரைக்கப்படுகிறது.",
            "LI-RADS": "≥20 mm APHE மற்றும் வாஷ்அவுட் உள்ள புண் LR-5 (உறுதியான HCC) என வகைப்படுத்தப்படும்.",
            "AJCC": "கட்டி அளவு மற்றும் MVI மீண்டும் வரும் அபாயத்தை நிர்ணயிக்கின்றன.",
        },
    },
}


def localize_phrase(lang_code: str, category: str, raw_val: str) -> str:
    """Translate dynamic English labels (risk tier, ALBI, Child-Pugh, pathway) into native script."""
    if lang_code == "en" or lang_code not in LOCALIZED_PHRASES:
        return raw_val
    table = LOCALIZED_PHRASES[lang_code].get(category, {})
    s = str(raw_val or "")
    if s in table:
        return table[s]
    s_up = s.upper()
    if category == "albi":
        for g in ("1", "2", "3"):
            if f"GRADE {g}" in s_up or s.strip() == g:
                return table.get(g, s)
    elif category == "cp":
        for c in ("A", "B", "C"):
            if f"CLASS {c}" in s_up or s_up.strip() == c:
                return table.get(c, s)
    elif category in ("pathway", "primary_rec"):
        if "0/A" in s_up or "STAGE 0" in s_up or "STAGE A" in s_up:
            return table.get("0/A", s)
        if "STAGE B" in s_up or "BCLC B" in s_up or "TACE" in s_up or "LOCOREGIONAL" in s_up:
            return table.get("B", s)
        if "STAGE C" in s_up or "BCLC C" in s_up or "SYSTEMIC" in s_up or "ATEZO" in s_up:
            return table.get("C", s)
        if "STAGE D" in s_up or "PALLIATIVE" in s_up or "SUPPORTIVE" in s_up:
            return table.get("D", s)
    elif category == "risk_tier":
        if "HIGH" in s_up:
            return table.get("High Risk", s)
        if "LOW" in s_up:
            return table.get("Low Risk", s)
        return table.get("Intermediate Risk", s)
    elif category == "cite_summary":
        for k in ("AASLD", "EASL", "LI-RADS", "AJCC"):
            if k in s_up:
                return table.get(k, s)
    return s


# Localized headings, metric labels, disclaimers, and patient-friendly explanations.
REPORT_I18N: Dict[str, Dict[str, str]] = {
    "en": {
        "banner": "HEPATOCOPILOT KNOWLEDGE-GROUNDED CLINICAL RAG REPORT",
        "title": "HepatoCopilot — Clinical Decision-Support Report",
        "section_summary_metrics": "1. Multimodal Summary Metrics",
        "section_provenance": "2. Pipeline Provenance & Model Status",
        "section_narrative": "3. Grounded Clinical Narrative & Citations",
        "section_patient_friendly": "4. Patient-Friendly Explanation",
        "sec_exec": "SECTION 1: EXECUTIVE SUMMARY",
        "sec_stage": "SECTION 2: STAGING JUSTIFICATION",
        "sec_rec": "SECTION 3: GUIDELINE-BACKED RECOMMENDATIONS",
        "sec_cite": "SECTION 4: VERIFIABLE GUIDELINE CITATIONS (FAISS RETRIEVAL)",
        "label_pathway": "Clinical Pathway",
        "label_primary_rec": "Primary Recommended Intervention",
        "label_patient": "Patient",
        "label_generated": "Generated",
        "label_language": "Report Language",
        "m_bclc": "BCLC Stage",
        "m_lirads": "LI-RADS",
        "m_volume": "Lesion Volume",
        "m_hazard": "Hazard Ratio",
        "m_afp": "Serum AFP",
        "m_risk": "Risk Tier",
        "m_albi": "ALBI Grade",
        "m_cp": "Child-Pugh",
        "disclaimer": (
            "NOTICE & CLINICAL DISCLAIMER: This report is generated by the HepatoCopilot "
            "clinical decision-support prototype and is NOT an autonomous diagnosis or "
            "substitute for professional medical judgement. All outputs require verification "
            "by a qualified clinician alongside complete patient history, imaging, and pathology."
        ),
        "patient_friendly": (
            "For {name}: The AI decision-support check found a liver lesion ({lirads}, about {vol:.2f} cm³) "
            "with a blood marker (AFP) of {afp:.1f} ng/mL. Overall liver function is graded as ALBI {albi} "
            "and Child-Pugh {cp}. Based on standard international guidelines ({pathway}), your doctor will "
            "discuss the safest next step—such as {primary_rec}. This summary is only to support your "
            "doctor's decision and is not a final diagnosis."
        ),
    },
    "hi": {
        "banner": "HepatoCopilot दिशानिर्देश-आधारित क्लिनिकल RAG रिपोर्ट",
        "title": "HepatoCopilot — क्लिनिकल निर्णय-सहायता रिपोर्ट",
        "section_summary_metrics": "1. मल्टीमॉडल सारांश मानक",
        "section_provenance": "2. पाइपलाइन स्रोत एवं मॉडल स्थिति",
        "section_narrative": "3. दिशानिर्देश-आधारित क्लिनिकल विवरण एवं संदर्भ",
        "section_patient_friendly": "4. रोगी-अनुकूल सरल सारांश",
        "sec_exec": "खंड 1: कार्यकारी सारांश",
        "sec_stage": "खंड 2: स्टेजिंग औचित्य",
        "sec_rec": "खंड 3: दिशानिर्देश-आधारित सिफारिशें",
        "sec_cite": "खंड 4: सत्यापित चिकित्सा दिशानिर्देश संदर्भ (FAISS)",
        "label_pathway": "क्लिनिकल उपचार मार्ग",
        "label_primary_rec": "प्राथमिक अनुशंसित उपचार",
        "label_patient": "रोगी",
        "label_generated": "रिपोर्ट तिथि",
        "label_language": "रिपोर्ट भाषा",
        "m_bclc": "BCLC स्टेज",
        "m_lirads": "LI-RADS",
        "m_volume": "घाव का आयतन",
        "m_hazard": "जोखिम अनुपात (HR)",
        "m_afp": "सीरम AFP",
        "m_risk": "जोखिम स्तर",
        "m_albi": "ALBI ग्रेड",
        "m_cp": "Child-Pugh",
        "exec_body": (
            "{name} (MRN: {mrn}, {age} वर्ष, {gender}) के लिए HepatoCopilot मल्टीमॉडल मूल्यांकन। "
            "इमेजिंग अवलोकन {lirads} के रूप में वर्गीकृत है और सीरम AFP {afp:.1f} ng/mL है। "
            "3D वॉल्यूमेट्रिक अनुमान से ट्यूमर आयतन {vol:.2f} cm³ है। DeepSurv मॉडल {tier} "
            "(HR: {hr:.2f}, अनुमानित मध्यिका उत्तरजीविता: {median} महीने) दर्शाता है। "
            "यकृत कार्य स्थिति: ALBI {albi}, Child-Pugh {cp}।"
        ),
        "stage_body": (
            "वर्तमान क्लिनिकल प्रोफ़ाइल को BCLC {stage} के रूप में वर्गीकृत किया गया है "
            "(ट्यूमर आयतन: {vol:.2f} cm³, AFP: {afp:.1f} ng/mL, Child-Pugh {cp}, ALBI {albi})। "
            "AASLD 2023 एवं EASL 2022 दिशानिर्देशों के अनुसार, यकृत कार्यक्षमता और ट्यूमर के आकार "
            "को ध्यान में रखकर बहु-विषयक ट्यूमर बोर्ड द्वारा उपचार योजना निर्धारित की जानी चाहिए।"
        ),
        "rec_body": (
            "1. प्राथमिक अनुशंसा: {primary_rec} ({pathway})।\n"
            "2. निगरानी एवं फॉलो-अप: चिकित्सक की सलाह के अनुसार कॉन्ट्रास्ट CT/MRI और सीरम AFP की नियमित जांच करें।\n"
            "3. सत्यापन: किसी भी उपचार निर्णय से पहले विशेषज्ञ हेपेटोलॉजिस्ट/ऑन्कोलॉजिस्ट से पुष्टि आवश्यक है।"
        ),
        "patient_friendly": (
            "{name} के लिए सरल जानकारी: इस जांच सहायता प्रणाली में लिवर में लगभग {vol:.2f} cm³ आकार का "
            "एक घाव ({lirads}) और AFP रक्त स्तर {afp:.1f} ng/mL दर्ज किया गया है। लिवर की कार्यक्षमता "
            "ALBI {albi} और Child-Pugh {cp} है। अंतरराष्ट्रीय दिशानिर्देशों के अनुसार डॉक्टर आपके साथ "
            "अगले सुरक्षित कदम (जैसे {primary_rec}) पर चर्चा करेंगे। यह अंतिम निदान नहीं है।"
        ),
        "disclaimer": (
            "महत्वपूर्ण सूचना: यह रिपोर्ट HepatoCopilot क्लिनिकल निर्णय-सहायता प्रोटोटाइप द्वारा बनाई गई है। "
            "यह स्वतंत्र चिकित्सा निदान नहीं है और डॉक्टर के निर्णय का विकल्प नहीं है।"
        ),
    },
    "kn": {
        "banner": "HepatoCopilot ಮಾರ್ಗಸೂಚಿ ಆಧಾರಿತ ವೈದ್ಯಕೀಯ RAG ವರದಿ",
        "title": "HepatoCopilot — ವೈದ್ಯಕೀಯ ನಿರ್ಧಾರ-ಸಹಾಯ ವರದಿ",
        "section_summary_metrics": "1. ಮಲ್ಟಿಮೋಡಲ್ ಸಾರಾಂಶ ಮಾಪನಗಳು",
        "section_provenance": "2. ಪೈಪ್‌ಲೈನ್ ಮೂಲ ಮತ್ತು ಮಾದರಿ ಸ್ಥಿತಿ",
        "section_narrative": "3. ಮಾರ್ಗಸೂಚಿ ಆಧಾರಿತ ವೈದ್ಯಕೀಯ ವಿವರಣೆ",
        "section_patient_friendly": "4. ರೋಗಿ-ಸ್ನೇಹಿ ಸರಳ ವಿವರಣೆ",
        "sec_exec": "ವಿಭಾಗ 1: ಕಾರ್ಯನಿರ್ವಾಹಕ ಸಾರಾಂಶ",
        "sec_stage": "ವಿಭಾಗ 2: ಹಂತ ನಿರ್ಧಾರ ಸಮರ್ಥನೆ",
        "sec_rec": "ವಿಭಾಗ 3: ಮಾರ್ಗಸೂಚಿ ಆಧಾರಿತ ಶಿಫಾರಸುಗಳು",
        "sec_cite": "ವಿಭಾಗ 4: ಪರಿಶೀಲಿತ ವೈದ್ಯಕೀಯ ಮಾರ್ಗಸೂಚಿ ಉಲ್ಲೇಖಗಳು (FAISS)",
        "label_pathway": "ಚಿಕಿತ್ಸಾ ಮಾರ್ಗ",
        "label_primary_rec": "ಪ್ರಾಥಮಿಕ ಶಿಫಾರಸು",
        "label_patient": "ರೋಗಿ",
        "label_generated": "ರಚಿಸಿದ ದಿನಾಂಕ",
        "label_language": "ವರದಿ ಭಾಷೆ",
        "m_bclc": "BCLC ಹಂತ",
        "m_lirads": "LI-RADS",
        "m_volume": "ಗಡ್ಡೆಯ ಗಾತ್ರ",
        "m_hazard": "ಅಪಾಯ ಅನುಪಾತ (HR)",
        "m_afp": "ಸೀರಮ್ AFP",
        "m_risk": "ಅಪಾಯ ಮಟ್ಟ",
        "m_albi": "ALBI ಶ್ರೇಣಿ",
        "m_cp": "Child-Pugh",
        "exec_body": (
            "{name} (MRN: {mrn}, {age} ವರ್ಷ, {gender}) ಅವರಿಗಾಗಿ HepatoCopilot ಮಲ್ಟಿಮೋಡಲ್ ಮೌಲ್ಯಮಾಪನ. "
            "ಇಮೇಜಿಂಗ್ ವರ್ಗೀಕರಣ {lirads} ಮತ್ತು ಸೀರಮ್ AFP ಮಟ್ಟ {afp:.1f} ng/mL ಆಗಿದೆ. "
            "3D ಅಂದಾಜಿನ ಪ್ರಕಾರ ಗಡ್ಡೆಯ ಗಾತ್ರ {vol:.2f} cm³. DeepSurv ಮಾದರಿಯು {tier} "
            "(HR: {hr:.2f}, ಅಂದಾಜು ಮಧ್ಯಮ ಬದುಕುಳಿಯುವ ಅವಧಿ: {median} ತಿಂಗಳು) ತೋರಿಸುತ್ತದೆ. "
            "ಯಕೃತ್ತಿನ ಕಾರ್ಯ: ALBI {albi}, Child-Pugh {cp}."
        ),
        "stage_body": (
            "ಪ್ರಸ್ತುತ ವೈದ್ಯಕೀಯ ಸ್ಥಿತಿಯನ್ನು BCLC {stage} ಎಂದು ವರ್ಗೀಕರಿಸಲಾಗಿದೆ "
            "(ಗಡ್ಡೆಯ ಗಾತ್ರ: {vol:.2f} cm³, AFP: {afp:.1f} ng/mL, Child-Pugh {cp}, ALBI {albi}). "
            "AASLD 2023 ಮತ್ತು EASL 2022 ಮಾರ್ಗಸೂಚಿಗಳ ಪ್ರಕಾರ ಬಹು-ವಿಭಾಗೀಯ ಟ್ಯೂಮರ್ ಬೋರ್ಡ್‌ನಲ್ಲಿ ಚಿಕಿತ್ಸಾ "
            "ಯೋಜನೆಯನ್ನು ಪರಿಶೀಲಿಸುವುದು ಸೂಕ್ತ."
        ),
        "rec_body": (
            "1. ಪ್ರಾಥಮಿಕ ಶಿಫಾರಸು: {primary_rec} ({pathway}).\n"
            "2. ನಿಗಾ: ವೈದ್ಯರ ಸಲಹೆಯಂತೆ ನಿಯಮಿತ CT/MRI ಮತ್ತು ಸೀರಮ್ AFP ಪರೀಕ್ಷೆ.\n"
            "3. ಪರಿಶೀಲನೆ: ಯಾವುದೇ ಚಿಕಿತ್ಸೆಗೆ ಮುನ್ನ ತಜ್ಞ ಹೆಪಟಾಲಜಿಸ್ಟ್/ಆಂಕಾಲಜಿಸ್ಟ್ ಪರಿಶೀಲನೆ ಕಡ್ಡಾಯ."
        ),
        "patient_friendly": (
            "{name} ಅವರಿಗಾಗಿ ಸರಳ ವಿವರಣೆ: ಈ ಸಹಾಯಕ ವರದಿಯಲ್ಲಿ ಯಕೃತ್ತಿನಲ್ಲಿ ಸುಮಾರು {vol:.2f} cm³ ಗಾತ್ರದ "
            "ಗಡ್ಡೆ ({lirads}) ಮತ್ತು AFP ಮಟ್ಟ {afp:.1f} ng/mL ಕಂಡುಬಂದಿದೆ. ಯಕೃತ್ತಿನ ಕಾರ್ಯ ಸ್ಥಿತಿ "
            "ALBI {albi}, Child-Pugh {cp}. ಅಂತರರಾಷ್ಟ್ರೀಯ ಮಾರ್ಗಸೂಚಿಗಳ ಆಧಾರದ ಮೇಲೆ ವೈದ್ಯರು ಮುಂದಿನ "
            "ಸುರಕ್ಷಿತ ಹಂತವನ್ನು ({primary_rec}) ನಿಮ್ಮೊಂದಿಗೆ ಚರ್ಚಿಸುತ್ತಾರೆ. ಇದು ಅಂತಿಮ ರೋಗನಿರ್ಣಯವಲ್ಲ."
        ),
        "disclaimer": (
            "ಪ್ರಮುಖ ಸೂಚನೆ: ಈ ವರದಿಯು HepatoCopilot ವೈದ್ಯಕೀಯ ನಿರ್ಧಾರ-ಸಹಾಯ ಪ್ರೋಟೋಟೈಪ್‌ನಿಂದ ರಚಿತವಾಗಿದೆ. "
            "ಇದು ಸ್ವತಂತ್ರ ರೋಗನಿರ್ಣಯವಲ್ಲ ಮತ್ತು ವೈದ್ಯರ ತೀರ್ಮಾನಕ್ಕೆ ಪರ್ಯಾಯವಲ್ಲ."
        ),
    },
    "te": {
        "banner": "HepatoCopilot మార్గదర్శకాల ఆధారిత క్లినికల్ RAG నివేదిక",
        "title": "HepatoCopilot — క్లినికల్ నిర్ణయ-సహాయ నివేదిక",
        "section_summary_metrics": "1. మల్టీమోడల్ సారాంశ కొలతలు",
        "section_provenance": "2. పైప్‌లైన్ మూలం మరియు మోడల్ స్థితి",
        "section_narrative": "3. మార్గదర్శకాల ఆధారిత క్లినికల్ వివరణ",
        "section_patient_friendly": "4. రోగికి సులభమైన వివరణ",
        "sec_exec": "విభాగం 1: కార్యనిర్వాహక సారాంశం",
        "sec_stage": "విభాగం 2: స్టేజింగ్ సమర్థన",
        "sec_rec": "విభాగం 3: మార్గదర్శకాల ఆధారిత సిఫార్సులు",
        "sec_cite": "విభాగం 4: ధృవీకరించిన మార్గదర్శక సూచనలు (FAISS)",
        "label_pathway": "చికిత్సా మార్గం",
        "label_primary_rec": "ప్రధాన సిఫార్సు",
        "label_patient": "రోగి",
        "label_generated": "తేదీ",
        "label_language": "నివేదిక భాష",
        "m_bclc": "BCLC దశ",
        "m_lirads": "LI-RADS",
        "m_volume": "గాయం పరిమాణం",
        "m_hazard": "రిస్క్ నిష్పత్తి (HR)",
        "m_afp": "సీరమ్ AFP",
        "m_risk": "రిస్క్ స్థాయి",
        "m_albi": "ALBI గ్రేడ్",
        "m_cp": "Child-Pugh",
        "exec_body": (
            "{name} (MRN: {mrn}, {age} సం., {gender}) కోసం HepatoCopilot మల్టీమోడల్ అంచనా. "
            "ఇమేజింగ్ వర్గీకరణ {lirads}, సీరమ్ AFP {afp:.1f} ng/mL, మరియు 3D ట్యూమర్ పరిమాణం {vol:.2f} cm³. "
            "DeepSurv మోడల్ {tier} (HR: {hr:.2f}, అంచనా మధ్యస్థ మనుగడ: {median} నెలలు) చూపిస్తోంది. "
            "కాలేయ పనితీరు: ALBI {albi}, Child-Pugh {cp}."
        ),
        "stage_body": (
            "ప్రస్తుత క్లినికల్ ప్రొఫైల్ BCLC {stage} గా వర్గీకరించబడింది "
            "(పరిమాణం: {vol:.2f} cm³, AFP: {afp:.1f} ng/mL, Child-Pugh {cp}, ALBI {albi}). "
            "AASLD 2023 మరియు EASL 2022 మార్గదర్శకాల ప్రకారం మల్టీడిసిప్లినరీ ట్యూమర్ బోర్డు సమీక్ష అవసరం."
        ),
        "rec_body": (
            "1. ప్రధాన సిఫార్సు: {primary_rec} ({pathway}).\n"
            "2. ఫాలో-అప్: వైద్యుల సూచన ప్రకారం CT/MRI మరియు AFP పరీక్షలు.\n"
            "3. ధృవీకరణ: తుది చికిత్సా నిర్ణయానికి ముందు నిపుణ వైద్యుని నిర్ధారణ తప్పనిసరి."
        ),
        "patient_friendly": (
            "{name} కోసం సులభమైన వివరణ: ఈ సహాయ నివేదికలో కాలేయంలో సుమారు {vol:.2f} cm³ పరిమాణం గల "
            "గాయం ({lirads}) మరియు AFP విలువ {afp:.1f} ng/mL నమోదైంది. కాలేయ పనితీరు ALBI {albi}, "
            "Child-Pugh {cp}. మీ వైద్యుడు అంతర్జాతీయ మార్గదర్శకాల ప్రకారం తదుపరి సురక్షిత చర్యను "
            "({primary_rec}) వివరిస్తారు. ఇది తుది నిర్ధారణ కాదు."
        ),
        "disclaimer": (
            "ముఖ్య గమనిక: ఈ నివేదిక HepatoCopilot క్లినికల్ నిర్ణయ-సహాయ ప్రోటోటైప్ ద్వారా రూపొందించబడింది. "
            "ఇది స్వతంత్ర వైద్య నిర్ధారణ కాదు."
        ),
    },
    "ta": {
        "banner": "HepatoCopilot வழிகாட்டுதல் அடிப்படையிலான மருத்துவ RAG அறிக்கை",
        "title": "HepatoCopilot — மருத்துவ முடிவு-உதவி அறிக்கை",
        "section_summary_metrics": "1. பல்துறை சுருக்க அளவீடுகள்",
        "section_provenance": "2. செயல்முறை மூலம் மற்றும் மாதிரி நிலை",
        "section_narrative": "3. வழிகாட்டுதல் அடிப்படையிலான மருத்துவ விளக்கம்",
        "section_patient_friendly": "4. நோயாளிக்கு எளிய விளக்கம்",
        "sec_exec": "பிரிவு 1: நிர்வாக சுருக்கம்",
        "sec_stage": "பிரிவு 2: நிலை நிர்ணய விளக்கம்",
        "sec_rec": "பிரிவு 3: வழிகாட்டுதல் பரிந்துரைகள்",
        "sec_cite": "பிரிவு 4: சரிபார்க்கப்பட்ட மருத்துவ ஆதாரங்கள் (FAISS)",
        "label_pathway": "சிகிச்சை பாதை",
        "label_primary_rec": "முதன்மை பரிந்துரை",
        "label_patient": "நோயாளி",
        "label_generated": "தேதி",
        "label_language": "அறிக்கை மொழி",
        "m_bclc": "BCLC நிலை",
        "m_lirads": "LI-RADS",
        "m_volume": "கட்டி அளவு",
        "m_hazard": "ஆபத்து விகிதம் (HR)",
        "m_afp": "சீரம் AFP",
        "m_risk": "ஆபத்து நிலை",
        "m_albi": "ALBI தரம்",
        "m_cp": "Child-Pugh",
        "exec_body": (
            "{name} (MRN: {mrn}, {age} வயது, {gender}) அவர்களுக்கான HepatoCopilot பல்துறை மதிப்பீடு. "
            "படப்பிடிப்பு வகைப்பாடு {lirads}, சீரம் AFP {afp:.1f} ng/mL மற்றும் 3D கட்டி அளவு {vol:.2f} cm³. "
            "DeepSurv மாதிரி {tier} (HR: {hr:.2f}, மதிப்பிடப்பட்ட சராசரி வாழ்நாள்: {median} மாதங்கள்) காட்டுகிறது. "
            "கல்லீரல் செயல்பாடு: ALBI {albi}, Child-Pugh {cp}."
        ),
        "stage_body": (
            "தற்போதைய மருத்துவ நிலை BCLC {stage} என வகைப்படுத்தப்பட்டுள்ளது "
            "(அளவு: {vol:.2f} cm³, AFP: {afp:.1f} ng/mL, Child-Pugh {cp}, ALBI {albi}). "
            "AASLD 2023 மற்றும் EASL 2022 வழிகாட்டுதல்களின்படி பல்துறை மருத்துவக் குழுவின் ஆய்வு பரிந்துரைக்கப்படுகிறது."
        ),
        "rec_body": (
            "1. முதன்மை பரிந்துரை: {primary_rec} ({pathway}).\n"
            "2. தொடர் கண்காணிப்பு: மருத்துவர் ஆலோசனைப்படி CT/MRI மற்றும் AFP பரிசோதனைகள்.\n"
            "3. உறுதிப்படுத்தல்: எந்த சிகிச்சைக்கும் முன் நிபுணர் மருத்துவரின் சரிபார்ப்பு அவசியம்."
        ),
        "patient_friendly": (
            "{name} அவர்களுக்கான எளிய விளக்கம்: இந்த முடிவு-உதவி அறிக்கையில் கல்லீரலில் சுமார் {vol:.2f} cm³ "
            "அளவிலான புண் ({lirads}) மற்றும் AFP அளவு {afp:.1f} ng/mL பதிவாகியுள்ளது. கல்லீரல் செயல்பாடு "
            "ALBI {albi}, Child-Pugh {cp}. சர்வதேச வழிகாட்டுதல்களின்படி மருத்துவர் அடுத்த கட்ட நடவடிக்கையை "
            "({primary_rec}) உங்களுடன் விவாதிப்பார். இது இறுதி நோயறிதல் அல்ல."
        ),
        "disclaimer": (
            "முக்கிய அறிவிப்பு: இந்த அறிக்கை HepatoCopilot மருத்துவ முடிவு-உதவி முன்மாதிரியால் உருவாக்கப்பட்டது. "
            "இது சுயாதீன நோயறிதல் அல்ல."
        ),
    },
}
