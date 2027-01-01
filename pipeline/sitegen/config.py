"""Stable site metadata and catalogue display configuration."""

SITE_NAME = "नेपाली अभिलेख"
SITE_TAGLINE = "स्वतन्त्र, सार्वजनिक नेपाली साहित्य"
SITE_TAGLINE_EN = "A free archive of Nepali literature"
SITE_URL = "https://www.nepaliarchives.org/"
CONTACT = "mail@nepaliarchives.org"
REPO_URL = "https://github.com/chinge55/nepali_archives"

GENRE = {
    "mahakavya": ("महाकाव्य", "Epics"),
    "khandakavya": ("खण्डकाव्य", "Narrative poems"),
    "upanyas": ("उपन्यास", "Novels"),
    "natak": ("नाटक", "Plays"),
    "katha": ("कथा", "Stories"),
    "nibandha": ("निबन्ध", "Essays"),
    "kavita": ("कविता", "Poems"),
    "balkavita": ("बालकविता", "Children's poems"),
    "git": ("गीत", "Songs"),
    "bhajan": ("भजन", "Devotional songs"),
    "gazal": ("गजल", "Ghazals"),
}

GENRE_ORDER = [
    "mahakavya",
    "khandakavya",
    "upanyas",
    "natak",
    "katha",
    "nibandha",
    "kavita",
    "balkavita",
    "git",
    "bhajan",
    "gazal",
]

# Authors absent from this optional display registry fall back to work metadata.
AUTHORS = {
    "devkota": ("लक्ष्मीप्रसाद देवकोटा", "Laxmi Prasad Devkota", "1909–1959"),
    "bhanubhakta_acharya": (
        "भानुभक्त आचार्य",
        "Bhanubhakta Acharya",
        "1814–1868",
    ),
    "lekhnath_paudyal": ("लेखनाथ पौड्याल", "Lekhnath Paudyal", "1884–1966"),
    "bhimnidhi_tiwari": ("भीमनिधि तिवारी", "Bhimnidhi Tiwari", "1912–1973"),
    "motiram_bhatta": ("मोतीराम भट्ट", "Motiram Bhatta", "1866–1896"),
    "gopalaprasad_rimal": ("गोपालप्रसाद रिमाल", "Gopal Prasad Rimal", "1918–1973"),
    "hriday_chandra_sinh_pradhan": ("हृदयचन्द्रसिंह प्रधान", "Hridaya Chandra Singh Pradhan", "1916–1960"),
    "baburam_acharya": ("बाबुराम आचार्य", "Baburam Acharya", "1888–1972"),
    "guruprasad_mainali": ("गुरुप्रसाद मैनाली", "Guru Prasad Mainali", "1900–1971"),
    "jagannath_upadhyay_guraganyin": ("जगन्नाथ उपाध्याय गुरागाञीं", "Jagannath Upadhyaya Guragāñī", "c. 1900–c. 1966"),
    "bhairav_aryal": ("भैरव अर्याल", "Bhairav Aryal", "1936–1976"),
    "shankar_lamichhane": ("शङ्कर लामिछाने", "Shankar Lamichhane", "1928–1976"),
    "gyandil_das": ("ज्ञानदिल दास", "Gyandil Das", "c. 1821–1883"),
    "tarini_prasad_koirala": ("तारिणीप्रसाद कोइराला", "Tarini Prasad Koirala", "1922–1974"),
    "shilaj_baral": ("शिलज बराल", "Shilaj Baral", ""),
    "shambhuprasad_dhungyal": ("शम्भुप्रसाद ढुंग्याल", "Shambhu Prasad Dhungyal", "c. 1890–c. 1929"),
    "sundarananda_banda": ("सुन्दरानन्द बाँडा", "Sundarananda Banda", "c. 1783–after 1834"),
    "haridas": ("कवि हरिदास", "Kavi Haridas", "born c. 1843–1853"),
    "pahalman_singh_swar": ("पहलमानसिंह स्वाँर", "Pahalman Singh Swar", "1878–1934"),
    "balchandra_sharma": ("बालचन्द्र शर्मा", "Balchandra Sharma", "1919–1975"),
    "agyat": ("अज्ञात", "Anonymous", ""),
}

PROSE_GENRES = {"upanyas", "natak", "katha", "nibandha"}

# Editorial browse groups, independent of lifespan and per-work rights.
# Unregistered authors remain visible under a neutral heading.
AUTHOR_GROUPS = {
    "devkota": "heritage",
    "bhanubhakta_acharya": "heritage",
    "lekhnath_paudyal": "heritage",
    "bhimnidhi_tiwari": "heritage",
    "motiram_bhatta": "heritage",
    "gopalaprasad_rimal": "heritage",
    "hriday_chandra_sinh_pradhan": "heritage",
    "baburam_acharya": "heritage",
    "guruprasad_mainali": "heritage",
    "jagannath_upadhyay_guraganyin": "heritage",
    "bhairav_aryal": "heritage",
    "shankar_lamichhane": "heritage",
    "gyandil_das": "heritage",
    "tarini_prasad_koirala": "heritage",
    "shilaj_baral": "contributions",
    "shambhuprasad_dhungyal": "heritage",
    "sundarananda_banda": "heritage",
    "haridas": "heritage",
    "pahalman_singh_swar": "heritage",
    "balchandra_sharma": "heritage",
    "agyat": "heritage",
}

# The works the home page suggests first: a narrative poem, a story and a poem, by three authors.
HOME_WORKS = (
    ("devkota", "munamadan"),
    ("guruprasad_mainali", "naso"),
    ("lekhnath_paudyal", "pijarako_suga"),
)

# The books on the home page, as collection slugs: well-known ones whose cover is drawn, by several authors.
HOME_BOOKS = ("putali", "naso", "ebstryakta_chintan_pyaj", "amako_sapana", "dadimako_rukhaner", "jay_bhundi")

# The metres on the home page: well known, unlike one another in how they move, with lines of several poets.
HOME_METRES = ("jhyaure", "malini", "mandakranta", "padakulak", "shardul", "bhujanga")

# Works that stand for an author on the authors page, as work ids. Authors not listed
# here show the first works of their list.
AUTHOR_WORKS = {
    "devkota": ("munamadan", "pagal", "shakuntala"),
    "bhanubhakta_acharya": ("ramayana", "badhushiksha", "ghasi"),
    "lekhnath_paudyal": ("tarun_tapasi", "ritu_bichar", "pijarako_suga"),
    "motiram_bhatta": ("kabi_bhanubhaktako_jibanacharitr", "pikadut", "yata_herya_yatai"),
    "gopalaprasad_rimal": ("masan", "amako_sapana"),
    "hriday_chandra_sinh_pradhan": ("swasnimanchhe", "ek_chihan", "tis_rupiya_not"),
    "guruprasad_mainali": ("naso", "paralako_ago", "chhimeki"),
    "bhairav_aryal": ("jay_bhudi", "galabandi"),
    "shankar_lamichhane": ("ebstryakta_chintan_pyaj", "gaunthaliko_gud"),
    "bhimnidhi_tiwari": ("amar_putra", "sadhaiko_lagi_aune_bhae", "akhir_sab_ho_mato"),
    "jagannath_upadhyay_guraganyin": ("charpat_manyjari", "satpurushaka_gun", "pashchattap_pachhuto"),
    "shilaj_baral": ("rabi", "sundarata", "ma"),
}

# The name an author is commonly known by, for the line below a cover on the home page.
AUTHOR_SHORT = {
    "devkota": "देवकोटा",
    "bhanubhakta_acharya": "भानुभक्त",
    "lekhnath_paudyal": "लेखनाथ",
    "bhimnidhi_tiwari": "तिवारी",
    "gopalaprasad_rimal": "रिमाल",
    "hriday_chandra_sinh_pradhan": "हृदयचन्द्र",
    "baburam_acharya": "बाबुराम",
    "guruprasad_mainali": "मैनाली",
    "bhairav_aryal": "अर्याल",
    "shankar_lamichhane": "लामिछाने",
    "tarini_prasad_koirala": "कोइराला",
    "shambhuprasad_dhungyal": "ढुंग्याल",
    "pahalman_singh_swar": "पहलमान",
    "balchandra_sharma": "बालचन्द्र",
    "sundarananda_banda": "सुन्दरानन्द",
    "gyandil_das": "ज्ञानदिल",
    "haridas": "हरिदास",
    "motiram_bhatta": "मोतीराम",
    "jagannath_upadhyay_guraganyin": "जगन्नाथ",
    "agyat": "अज्ञात",
    "shilaj_baral": "शिलज",
}

AUTHOR_SECTIONS = {
    "heritage": (
        "साहित्यिक सम्पदा",
        "सार्वजनिक डोमेनमा रहेका नेपाली साहित्यका ऐतिहासिक कृति।",
    ),
    "contributions": (
        "स्रष्टाको योगदान",
        "आफ्ना कृति सार्वजनिक डोमेनमा समर्पित गर्ने स्रष्टाहरूको योगदान।",
    ),
    "other": ("अन्य लेखकहरू", "अभिलेखमा उपलब्ध अन्य लेखकका कृति।"),
}
