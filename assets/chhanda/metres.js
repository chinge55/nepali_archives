// Source-checked classical fixtures. The writer's full catalogue is built by createMetres below.
export const GANAS = { य: 'LGG', म: 'GGG', त: 'GGL', र: 'GLG', ज: 'LGL', भ: 'GLL', न: 'LLL', स: 'LLG' };
const source = '../authors/devkota/shakuntala/';
export const CLASSICAL_METRES = [
  {
    id: 'bhujanga', name: 'भुजङ्गप्रयात', ganas: ['य', 'य', 'य', 'य'], tail: '',
    description: 'हरेक पाउमा १२ अक्षर। लघु–गुरु–गुरुको क्रम चारपटक दोहोरिन्छ।',
    pauses: [], pauseNote: 'गणका तीन–तीन अक्षरको समूहले लय समात्न सघाउँछ।',
    example: 'नटी मेनका छम्छमाउन् अगाडि ।\nकटी भाँच्न लच्की लिई चाल भारी ॥\nभुलून् गर्व हेरी सबै आज साधु ।\nमसीनो कलाको भजी मोहजादू ॥',
    citation: 'शाकुन्तल · चतुर्थ सर्ग · श्लोक ४', source,
    page: 50, folio: '५६',
  },
  {
    id: 'vasanta', name: 'वसन्ततिलका', ganas: ['त', 'भ', 'ज', 'ज'], tail: 'GG',
    description: 'हरेक पाउमा १४ अक्षर। त, भ, ज, ज गणपछि दुई गुरु आउँछन्।',
    pauses: [8], pauseNote: 'आठौँ अक्षरपछिको विश्राम अभ्यासको सङ्केत हो; शब्द काटेर नपढ्नुहोस्।',
    example: 'ऐनासमान हलपी जलतुल्य साफ ।\nनिष्पाप शुद्ध दिलमा नभएर ताप ॥',
    citation: 'शाकुन्तल · सप्तम सर्ग · श्लोक १२ का पहिले दुई पाउ', source,
    page: 100, folio: '१०६',
  },
  {
    id: 'shardul', name: 'शार्दूलविक्रीडित', ganas: ['म', 'स', 'ज', 'स', 'त', 'त'], tail: 'G',
    description: 'हरेक पाउमा १९ अक्षर। म, स, ज, स, त, त गणपछि एक गुरु आउँछ।',
    pauses: [12], pauseNote: 'बाह्रौँ अक्षरपछि यति। त्यहाँ शब्द पूरा भएमा पाठमा विश्राम लिन सजिलो हुन्छ।',
    example: 'चिम्ली लोचन दीर्घकाल तपमा खोलेर वासन्तिका ।\nनाच्दी सुन्दर तालले पवनमा देखी फुलेकी लता ॥',
    citation: 'शाकुन्तल · प्रथम सर्ग · श्लोक १ का पहिले दुई पाउ', source,
    page: 3, folio: '९',
  },
  {
    id: 'malini', name: 'मालिनी', ganas: ['न', 'न', 'म', 'य', 'य'], tail: '',
    description: 'हरेक पाउमा १५ अक्षर। न, न, म, य, य गणको क्रम हुन्छ।',
    pauses: [8], pauseNote: 'आठौँ अक्षरपछि यति। त्यहाँ शब्द पूरा गरेर विश्राम लिनुहोस्।',
    example: 'विपिन छ बहु-शाखा-रम्य, ऊँचा विशाल ।\nविटपदलहरूको शीतल स्निग्धजाल ॥',
    citation: 'शाकुन्तल · द्वितीय सर्ग · श्लोक १ का पहिले दुई पाउ', source,
    page: 16, folio: '२२',
  },
  {
    id: 'shikharini', name: 'शिखरिणी', ganas: ['य', 'म', 'न', 'स', 'भ'], tail: 'LG',
    description: 'हरेक पाउमा १७ अक्षर। य, म, न, स, भ गणपछि एक लघु र एक गुरु आउँछ।',
    pauses: [6], pauseNote: 'छैटौँ अक्षरपछि यति। त्यहाँ शब्द पूरा गरेर विश्राम लिनुहोस्।',
    example: 'यहाँ आए कोही दिन बहुत तेजी नृपवर ।\nजगज्जेता बन्ने प्रबल मनमा कीर्तिशिखर ॥',
    citation: 'शाकुन्तल · द्वितीय सर्ग · श्लोक १८ का पहिले दुई पाउ', source,
    page: 20, folio: '२६',
  },
  {
    id: 'totaka', name: 'तोटक', ganas: ['स', 'स', 'स', 'स'], tail: '',
    description: 'हरेक पाउमा १२ अक्षर। लघु–लघु–गुरुको क्रम चारपटक दोहोरिन्छ।',
    pauses: [], pauseNote: 'तीन–तीन अक्षरका चार समूहबाट लय समात्नुहोस्; शब्द काटेर नपढ्नुहोस्।',
    example: 'सुनको भव भो सुनको जलले ।\nसुन तार बजाउँछ कल्कलले ॥',
    citation: 'शाकुन्तल · तृतीय सर्ग · श्लोक १ का अन्तिम दुई पाउ', source,
    page: 28, folio: '३४',
  },
  {
    id: 'drutavilambita', name: 'द्रुतविलम्बित', ganas: ['न', 'भ', 'भ', 'र'], tail: '',
    description: 'हरेक पाउमा १२ अक्षर। न, भ, भ, र गणको क्रम हुन्छ।',
    pauses: [4], pauseNote: 'चार अक्षरपछि विश्रामको सङ्केत। शब्द पूरा भएको ठाउँमा लय मिलाएर पढ्नुहोस्।',
    example: 'कनककान्ति छ बादल खुट्किला ।\nसुरपुरीतिरको नभ सान्ध्यमा ॥',
    citation: 'शाकुन्तल · तृतीय सर्ग · श्लोक २५ का पहिले दुई पाउ', source,
    page: 34, folio: '४०',
  },
  {
    id: 'shalini', name: 'शालिनी', ganas: ['म', 'त', 'त'], tail: 'GG',
    description: 'हरेक पाउमा ११ अक्षर। म, त, त गणपछि दुई गुरु आउँछन्।',
    pauses: [4], pauseNote: 'चौथो अक्षरपछि यति। त्यहाँ शब्द पूरा गरेर विश्राम लिनुहोस्।',
    example: 'यस्तै लीला बाल्यमा चारु खेली ।\nमीठो पाई सौख्य जस्ती हवेली ॥',
    citation: 'शाकुन्तल · सप्तम सर्ग · श्लोक ५० का पहिले दुई पाउ', source,
    page: 108, folio: '११४',
  },
  {
    id: 'sragdhara', name: 'स्रग्धरा', ganas: ['म', 'र', 'भ', 'न', 'य', 'य', 'य'], tail: '',
    description: 'हरेक पाउमा २१ अक्षर। म, र, भ, न गणपछि तीन य गण आउँछन्।',
    pauses: [7, 14], pauseNote: 'सातौँ र चौधौँ अक्षरपछि यति। सात–सात अक्षरका तीन खण्डमा पढ्नुहोस्।',
    example: 'बढ्थिन् ती मालिनीका तट निकट हुने भावमा दिव्य रङ्गी ॥',
    citation: 'शाकुन्तल · सप्तम सर्ग · श्लोक ५३ को दोस्रो पाउ', source,
    page: 109, folio: '११५',
  },
  {
    id: 'mandakranta', name: 'मन्दाक्रान्ता', ganas: ['म', 'भ', 'न', 'त', 'त'], tail: 'GG',
    description: 'हरेक पाउमा १७ अक्षर। म, भ, न, त, त गणपछि दुई गुरु आउँछन्।',
    pauses: [4, 10], pauseNote: 'चौथो र दसौँ अक्षरपछि यति। चार, छ र सात अक्षरका खण्डमा पढ्नुहोस्।',
    example: 'लाली राम्रो गगनपटमा बस्छ है थोर काल ।\nस्वर्णाभाका पथि तिमिरले दुःखको फिँज्छ जाल ॥',
    citation: 'शाकुन्तल · सप्तदश सर्ग · श्लोक १ का अन्तिम दुई पाउ', source,
    page: 299, folio: '३०५',
  },
].map(m => ({ ...m, pattern: m.ganas.map(g => GANAS[g]).join('') + m.tail }));

export function createMetres(entries) {
  const sequences = {
    viyogini: ['LLGLLGLGLG', 'LLGGLLGLGLG'],
    pushpitagra: ['LLLLLLGLGLGG', 'LLLLGLLGLGLGG'],
  };
  const counts = { arya: ['matras', [12, 18, 12, 15]], vir: ['matras', [31]], sar: ['matras', [28]], sarasi: ['matras', [27]],
    anushtup: ['syllables', [8]], giti: ['matras', [12, 18]],
    aupachchhandasika: ['matras', [16, 18]], padakulak: ['matras', [16]] };
  const pauses = { prithvi: [8], vamshastha: [5], mattamayuri: [4], praharshini: [3], manavaka: [4], muzare_musamman_akhrab: [7] };
  return entries.map(entry => {
    const classical = CLASSICAL_METRES.find(m => m.id === entry.id);
    const counting = counts[entry.id];
    const mode = entry.pattern || entry.patterns || sequences[entry.id] ? 'pattern' : counting ? 'count' : 'guided';
    return { ...entry, mode, sequence: sequences[entry.id], measure: counting?.[0], targets: counting?.[1],
      pauses: classical?.pauses || pauses[entry.id] || [],
      groups: entry.groups || [], pauseNote: (entry.tips || []).join(' '),
      allowFinalFlexible: !['vir', 'sarasi'].includes(entry.id) && entry.kind !== 'bahr' && entry.kind !== 'folk' && entry.kind !== 'free-verse'
        && (!counting || counting[0] === 'matras'),
      extraFinalShort: entry.kind === 'bahr' && entry.id !== 'hazaj_musamman_salim',
      stanzaSize: entry.kind === 'bahr' ? 2 : entry.kind === 'free-verse' ? 0 : 4,
      lineName: entry.kind === 'free-verse' ? 'हरफ' : entry.kind === 'bahr' ? 'मिसरा' : 'पाउ',
    };
  });
}

export const VOCABULARY = ('मन वन तन जन धन जल फल घर भर पर कर वर अब तब सब र न त म छ हो यो त्यो ती यी को के कि पनि अनि अति गति मति रति कति यति यहाँ त्यहाँ जहाँ तिमी हामी उनी मेरो तिम्रो हाम्रो राम्रो प्यारो सानो ठूलो मीठो चिसो तातो उज्यालो अँध्यारो बिहान साँझ रात दिन जून घाम तारा आकाश धरा धरती नदी हिमाल पहाड फूल पात हावा बादल पानी माटो बाटो गाउँ देश सपना माया प्रेम आशा भाषा कविता कलम कागज गीत लय छन्द स्वर शब्द कथा व्यथा प्राण आँखा मुटु हृदय किरण जीवन जगत संसार अनन्त सुन्दर सरल कोमल निर्मल शीतल मधुर पवन कमल कुसुम लता वसन्त आनन्द प्रकाश विश्वास साहस करुणा भावना कल्पना सुगन्ध सुन सुनको मनको वनको जीवनको मायाको प्रेमको फूलको घामको चन्द्रमा पूर्णिमा उषा निशा हाँसो आँसु साथी आमा बाबा बाल बालक बालिका नानी शिशु युवा मान्छे मानव धरामा वनमा मनमा घरमा नदीमा नभमा पथमा सधैँ सबै नयाँ पुरानो आफ्नो अर्को पहिलो दोस्रो आयो गयो भयो दियो लियो गर लेख बोल हेर सुन बस चल हिँड फुल्यो खुल्यो भेट्यो खोज्यो नाच्यो गाऊ गाउँछु लेख्छु देख्छु हेर्छु भन्छु बन्छु रहन्छ बहन्छ हराउँछ मिल्छ चल्छ बल्छ हुन्छ').split(' ');
