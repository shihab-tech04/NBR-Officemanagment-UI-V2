// Read-only display metadata projected from Taxpayer V1 src/data/v11SourceHeads.ts
// Source commit: 697aa6184e1b17e1b0c6a5151fbcf5bd785fd9a3.
// Codes are recorded v11 source labels, NOT verified statutory sections or ACS codes.
// No payment records, balances, eligibility rules or synthetic reporting values.
export type OverviewSourceHead={id:number;codeEn:string;en:string;bn:string|null};
export const OVERVIEW_SOURCE_HEADS:readonly OverviewSourceHead[]=[
  {
    "id": 1,
    "codeEn": "16A",
    "en": "Surcharge",
    "bn": "সারচার্জ"
  },
  {
    "id": 2,
    "codeEn": "16F",
    "en": "Distributing Excess Stock dividend",
    "bn": "নির্ধারিত সীমা অপেক্ষা বেশি স্টক ডিভিডেন্ড প্রদানে প্রযোজ্য আয়কর"
  },
  {
    "id": 3,
    "codeEn": "16G",
    "en": "Maintaing excess retained earning",
    "bn": "নির্ধারিত সীমা অপেক্ষা বেশি রিটেইন্ড আর্নিং সংরক্ষণে প্রযোজ্য আয়কর"
  },
  {
    "id": 4,
    "codeEn": "19AAAA",
    "en": "Tax for undisclosed investment in stock market",
    "bn": "শেয়ারবাজারে অপ্রদর্শিত অর্থ বিনিয়োগে প্রদেয় আয়কর"
  },
  {
    "id": 5,
    "codeEn": "19AAAAA",
    "en": "Tax on undisclosed investment in flat, house,land",
    "bn": null
  },
  {
    "id": 6,
    "codeEn": "19BBBBB",
    "en": "Tax on undisclosed investment in flat, house,land",
    "bn": "অপ্রদর্শিত ফ্ল্যাট, বাড়ি ইত্যাদিতে প্রদর্শনে প্রদেয় আয়কর"
  },
  {
    "id": 7,
    "codeEn": "19DD",
    "en": "Investing in Economic Zone",
    "bn": "ইকোনোমিক জোনে অপ্রদর্শিত অর্থ বিনিয়োগে প্রদেয় আয়কর"
  },
  {
    "id": 8,
    "codeEn": "50",
    "en": "Deduction from Salary",
    "bn": "বেতন হতে উৎস কর"
  },
  {
    "id": 9,
    "codeEn": "50A",
    "en": "Deduction on discount of Bangladesh Bank Bill",
    "bn": "বাংলাদেশ ব্যাংক বিলের প্রকৃত মূল্যের উপর ডিসকাউন্ট এর উপর উৎস কর"
  },
  {
    "id": 10,
    "codeEn": "50B",
    "en": "Deduction from remuneration of MPs",
    "bn": "এমপিগণের ভাতার উপর উৎস কর"
  },
  {
    "id": 11,
    "codeEn": "51",
    "en": "Deduction on interest on securities",
    "bn": "সিকিউরিটিস এর সুদের উপর উৎস কর"
  },
  {
    "id": 12,
    "codeEn": "52(1)(a)",
    "en": "Execution of contract (other than a contract for providing or rendering a service mentioned in any other section of Chapter VII)",
    "bn": "ঠিকাদার এর বিলের উপর উৎস কর (Chapter VII এর যে কোনো ধারায় বর্ণিত সেবা সরবরাহ বা প্রদানের চুক্তি ভিন্ন অন্য চুক্তির ক্ষেত্রে)"
  },
  {
    "id": 13,
    "codeEn": "52(1)(b)",
    "en": "Supply of Goods",
    "bn": "ঠিকাদার এর বিলের উপর উৎস কর (পণ্য সরবরাহের ক্ষেত্রে)"
  },
  {
    "id": 14,
    "codeEn": "52(1)(c)",
    "en": "Manufacture, process or conversion",
    "bn": "ঠিকাদার এর বিলের উপর উৎস কর (প্রস্তুত প্রক্রিয়াকরণ বা রূপান্তর এর ক্ষেত্রে)"
  },
  {
    "id": 15,
    "codeEn": "52(1)(d)",
    "en": "Printing, packaging or binding",
    "bn": "ঠিকাদার এর বিলের উপর উৎস কর (প্রিন্টিং প্যাকেজিং বা বাইন্ডিং এর ক্ষেত্রে)"
  },
  {
    "id": 16,
    "codeEn": "52A",
    "en": "Deduction from payment for Royalties, Technical Know How and other intangibles",
    "bn": "রয়্যালটিজ, ফ্র্যাঞ্চাইজ, লাইসেন্স ফি, know-how, কপিরাইট, ট্রেডমার্ক,  সার্ভে ইত্যাদি সহ অন্যান্য সকল intangibles ব্যবহারে অর্থ প্রদানের উপর উৎস কর"
  },
  {
    "id": 17,
    "codeEn": "52AA(1)(1)",
    "en": "Advisory or Consultancy Service",
    "bn": "উপদেষ্টা অথবা কনসালটেন্সি সার্ভিস"
  },
  {
    "id": 18,
    "codeEn": "52AA(1)(2)",
    "en": "Professional service, technical services fee, or technical assistance fee",
    "bn": "প্রফেশনাল সার্ভিস, টেকনিক্যাল সার্ভিসেস, টেকনিক্যাল নো-হাউ বা টেকনিক্যাল এ্যাসিসটেন্স"
  },
  {
    "id": 19,
    "codeEn": "52AA(1)(3)(i)",
    "en": "Catering service",
    "bn": "ক্যাটারিং সার্ভিস"
  },
  {
    "id": 20,
    "codeEn": "52AA(1)(3)(ii)",
    "en": "Cleaning service",
    "bn": "ক্লিনিং সার্ভিস"
  },
  {
    "id": 21,
    "codeEn": "52AA(1)(3)(iii)",
    "en": "Collection and recovery agency",
    "bn": "কালেকশন এন্ড রিকভারী এজেন্সি"
  },
  {
    "id": 22,
    "codeEn": "52AA(1)(3)(iv)",
    "en": "Private security service",
    "bn": "প্রাইভেট সিকিউরিটি সার্ভিস"
  },
  {
    "id": 23,
    "codeEn": "52AA(1)(3)(v)",
    "en": "Manpower supply service",
    "bn": "জনবল সরবরাহ সার্ভিস"
  },
  {
    "id": 24,
    "codeEn": "52AA(1)(3)(vi)",
    "en": "Creative media service",
    "bn": "ক্রিয়েটিভ মিডিয়া সার্ভিস"
  },
  {
    "id": 25,
    "codeEn": "52AA(1)(3)(vii)",
    "en": "Public relations service",
    "bn": "পাবলিক রিলেশন/জনসংযোগ সার্ভিস"
  },
  {
    "id": 26,
    "codeEn": "52AA(1)(3)(viii)",
    "en": "Event management service",
    "bn": "ইভেন্ট ম্যানেজমেন্ট সার্ভিস"
  },
  {
    "id": 27,
    "codeEn": "52AA(1)(3)(ix)",
    "en": "Training, workshop, etc. organization and management service",
    "bn": "প্রশিক্ষণ, ওয়ার্কশপ ইত্যাদি সংগঠন ও ব্যবস্থাপনা সেবা"
  },
  {
    "id": 28,
    "codeEn": "52AA(1)(3)(x)",
    "en": "Courier service",
    "bn": "কুরিয়ার সেবা"
  },
  {
    "id": 29,
    "codeEn": "52AA(1)(3)(xi)",
    "en": "Packing and Shifting service",
    "bn": "প্যাকিং ও শিপিং সেবা"
  },
  {
    "id": 30,
    "codeEn": "52AA(1)(4)",
    "en": "Media buying agency service",
    "bn": "মিডিয়া বায়িং এজেন্সি সার্ভিস"
  },
  {
    "id": 31,
    "codeEn": "52AA(1)(5)",
    "en": "Indenting commission",
    "bn": "ইন্ডেন্টিং কমিশন"
  },
  {
    "id": 32,
    "codeEn": "52AA(1)(6)",
    "en": "Meeting fees, training fees or honorarium",
    "bn": "মিটিং ফি, প্রশিক্ষণ ফি বা সম্মানী ভাতা"
  },
  {
    "id": 33,
    "codeEn": "52AA(1)(7)",
    "en": "Mobile network operator, technical support service provider or service delivery agents engaged in mobile banking operations",
    "bn": "মোবাইল নেটওয়ার্ক অপারেটর, কারিগরী সহায়তা সেবা প্রদানকারী বা মোবাইল ব্যাংকিং কর্মকাণ্ডে নিয়োজিত সেবা সরবরাহ এজেন্ট"
  },
  {
    "id": 34,
    "codeEn": "52AA(1)(8)",
    "en": "Credit rating service",
    "bn": "ক্রেডিট রেটিং সেবা"
  },
  {
    "id": 35,
    "codeEn": "52AA(1)(9)",
    "en": "Motor garage or workshop",
    "bn": "মোটর গ্যারেজ বা ওয়ার্কশপ"
  },
  {
    "id": 36,
    "codeEn": "52AA(1)(10)",
    "en": "Private container port or dockyard service",
    "bn": "প্রাইভেট কন্টেইনার পোর্ট বা ডকইয়ার্ড সেবা"
  },
  {
    "id": 37,
    "codeEn": "52AA(1)(11)",
    "en": "Shipping agency commission",
    "bn": "শিপিং এজেন্সি কমিশন"
  },
  {
    "id": 38,
    "codeEn": "52AA(1)(12)",
    "en": "Stevedoring/berth operation commission",
    "bn": "স্টেভডোরিং বা বার্থ অপারেশন কমিশন"
  },
  {
    "id": 39,
    "codeEn": "52AA(1)(13)",
    "en": "Transport service, carrying service, vehicle rental service or ride sharing service",
    "bn": "যানবাহন সেবা, পরিবহন সেবা, গাড়ি ভাড়া সেবা, রাইড শেয়ারিং সেবা ইত্যাদি"
  },
  {
    "id": 40,
    "codeEn": "52AA(1)(13)(A)",
    "en": "Wheeling charge for electricity transmission",
    "bn": "বিদ্যুৎ সরবরাহের জন্য হুইলিং চার্জ"
  },
  {
    "id": 41,
    "codeEn": "52AA(1)(14)",
    "en": "Any other service which is not mentioned in Chapter VII of this Ordinance and is not a service provided by any bank, insurance or financial institutions",
    "bn": "অন্য যে কোনো সেবা যা এই অধ্যাদেশ এর অধ্যায় vii এ উল্লেখ নেই এবং কোনো ব্যাংক, বীমা কিংবা আথিক প্রতিষ্ঠান কর্তৃক কোনো সেবা প্রদান করা হয়নি"
  },
  {
    "id": 42,
    "codeEn": "52AAA",
    "en": "Collection of tax from clearing & forwarding agents",
    "bn": "ক্লিয়ারিং ও ফরোয়ার্ডিং এজেন্টদের নিকট থেকে কর সংগ্রহ"
  },
  {
    "id": 43,
    "codeEn": "52B",
    "en": "Collection of tax from Cigarette manufacturers",
    "bn": "সিগারেট প্রস্তুতকারকের নিকট থেকে কর সংগ্রহ"
  },
  {
    "id": 44,
    "codeEn": "52C",
    "en": "Deduction at source from Compensation against acquisition of property",
    "bn": "অধিগ্রহণকৃত সম্পত্তির বিপরীতে ক্ষতিপূরণ প্রদানে অর্থ পরিশোধে উৎস কর"
  },
  {
    "id": 45,
    "codeEn": "52D",
    "en": "Interest on saving instruments",
    "bn": "সঞ্চয়পত্রের সুদ হতে উৎস কর"
  },
  {
    "id": 46,
    "codeEn": "52DD",
    "en": "Deduction from WPF",
    "bn": "শ্রমিক অংশগ্রহণ তহবিল (WPF) হতে সুবিধাভোগীকে অর্থ পরিশোধ উৎস কর"
  },
  {
    "id": 47,
    "codeEn": "52F",
    "en": "Brick Manufacturer",
    "bn": "ইট প্রস্তুতকারকের লাইসেন্স নবায়নে উৎস কর"
  },
  {
    "id": 48,
    "codeEn": "52I",
    "en": "L/C Commission",
    "bn": "এলসি কমিশন"
  },
  {
    "id": 49,
    "codeEn": "52JJ",
    "en": "Travel Agent",
    "bn": "ট্রাভেল এজেন্ট"
  },
  {
    "id": 50,
    "codeEn": "52K",
    "en": "Trade License",
    "bn": "ট্রেড লাইসেন্স গ্রহণ বা নবায়ন"
  },
  {
    "id": 51,
    "codeEn": "52M",
    "en": "Freight forwarding agency commission",
    "bn": "ফ্রেইট ফরোয়ার্ড এজেন্সি কমিশন"
  },
  {
    "id": 52,
    "codeEn": "52N",
    "en": "Rental Power",
    "bn": "রেন্টাল পাওয়ার"
  },
  {
    "id": 53,
    "codeEn": "52P",
    "en": "Deduction of tax for services from convention hall, conference centre, etc",
    "bn": "কনভেনশন হল কনফারেন্স সেন্টার ইত্যাদি সেবার ক্ষেত্রে"
  },
  {
    "id": 54,
    "codeEn": "52Q",
    "en": "Deduction of tax from any Income remitted from abroad in connection with service, revenue sharing etc",
    "bn": "বিদেশী ব্যক্তিকে কোনো সেবার জন্য অর্জিত আয়ের উপর নিবাসীর কাছ থেকে কর কর্তন"
  },
  {
    "id": 55,
    "codeEn": "52R",
    "en": "International gateway service in respect of phone call",
    "bn": "আন্তর্জাতিক ফোন কল বাবদ প্রাপ্তি"
  },
  {
    "id": 56,
    "codeEn": "52T",
    "en": "Payment in excess of premium paid on life insurance policy",
    "bn": "জীবন বীমা পলিসির প্রিমিয়ামের অতিরিক্ত মুনাফা পরিশোধ"
  },
  {
    "id": 57,
    "codeEn": "52U",
    "en": "Payment on account of purchase through local L/C",
    "bn": "লোকাল এল সি এর মাধ্যমে মালামাল ক্রয় বাবদ অর্থ পরিশোধ"
  },
  {
    "id": 58,
    "codeEn": "52V",
    "en": "Deduction from Payment by cellular mobile phone operator",
    "bn": "সেলুলার মোবাইল ফোন অপারেটর কর্তৃক কর্তন"
  },
  {
    "id": 59,
    "codeEn": "53",
    "en": "Import",
    "bn": "পণ্য আমদানি"
  },
  {
    "id": 60,
    "codeEn": "53A",
    "en": "Deduction at source from House property or Hotel Rent, Flat Rate",
    "bn": "গৃহ সম্পত্তির আয় হতে উৎসে কর্তন"
  },
  {
    "id": 61,
    "codeEn": "53AA",
    "en": "Shipping business of a resident",
    "bn": "নিবাসী করদাতার শিপিং ব্যবসা"
  },
  {
    "id": 62,
    "codeEn": "53B",
    "en": "Deduction of tax from income derived on Export of Manpower",
    "bn": "জনশক্তি রপ্তানি খাতের আয় থেকে কর কর্তন"
  },
  {
    "id": 63,
    "codeEn": "53BB",
    "en": "Export of knit wear and woven garments, terry towel, carton and accessories of garments industry, jute goods, frozen food, vegetables, leather goods ,packed food",
    "bn": "নীটওয়্যার ও  ওভেন গার্মেন্টস, টেরি টাওয়াল, গার্মেন্টস শিল্পের কার্টন ও এক্সেসরিজ, পাটজাত দ্রব্য, হিমায়িত খাদ্য, সবজি, চামড়াজাত পণ্য, মোড়কজাত খাদ্য রপ্তানি"
  },
  {
    "id": 64,
    "codeEn": "53BBB",
    "en": "Member of Stock Exchanges",
    "bn": "স্টক এক্সচেঞ্জের সদস্যদের শেয়ার হস্তান্তর"
  },
  {
    "id": 65,
    "codeEn": "53BBBB",
    "en": "Export of other goods",
    "bn": "অন্য সকল রপ্তানি"
  },
  {
    "id": 66,
    "codeEn": "53C",
    "en": "Goods or property sold by public auction",
    "bn": "পণ্য বা সম্পত্তি নিলামে বিক্রয়"
  },
  {
    "id": 67,
    "codeEn": "53CCC",
    "en": "Deduction or collection of tax at source from Courier Business of a non resident",
    "bn": "অনিবাসী কুরিয়ার ব্যবসা হতে কর কর্তন বা সংগ্রহ"
  },
  {
    "id": 68,
    "codeEn": "53D(1)",
    "en": "Purchasing a film, drama or television or radio programme",
    "bn": "অভিনেতা, অভিনেত্রী, পরিচালক, ইত্যাদি ব্যক্তিবর্গকে পরিশোধ (প্রোগ্রাম ক্রয়ের ক্ষেত্রে)"
  },
  {
    "id": 69,
    "codeEn": "53D(2)",
    "en": "Performing in a film, drama, advertisement or any television or radio programme",
    "bn": "অভিনেতা, অভিনেত্রী, পরিচালক, ইত্যাদি ব্যক্তিবর্গকে পরিশোধ (অভিনয়ের ক্ষেত্রে)"
  },
  {
    "id": 70,
    "codeEn": "53DDD",
    "en": "Deduction of tax at source from Export cash subsidy",
    "bn": "রপ্তানি নগদ সহায়তা"
  },
  {
    "id": 71,
    "codeEn": "53E(1)",
    "en": "Payment or allowing an amount to a distributor, name or to any other person by way of commission, discount, fees, incentive or performance bonus or any other performance related incentive or another payment or benefit of the similar nature for distribution or marketing of goods",
    "bn": "কমিশন ডিসকাউন্ট বা ফিস হতে কর সংগ্রহ"
  },
  {
    "id": 72,
    "codeEn": "53E(2)",
    "en": "Payment in relation to the promotion of the company or its goods to any person engaged in the distribution or marketing of the goods of the company",
    "bn": "কমিশন ডিসকাউন্ট বা ফিস হতে কর সংগ্রহ (উক্ত কোম্পানির পণ্য বিতরণ বা বিপনন বা উন্নয়নের জন্য)"
  },
  {
    "id": 73,
    "codeEn": "53E(3)",
    "en": "Any company, other than an oil marketing company, which sells goods at a price lower than the retail price fixed by such company",
    "bn": "তৈল বাজারজাতকরণ কোম্পানি ভিন্ন অন্য কোম্পানির ক্ষেত্রে"
  },
  {
    "id": 74,
    "codeEn": "53EE",
    "en": "Deduction of tax from Commission or remuneration paid to agent of foreign buyer",
    "bn": "বিদেশী ক্রেতার এজেন্টকে কমিশন বা রেমুনারেশন পরিশোধ"
  },
  {
    "id": 75,
    "codeEn": "53F",
    "en": "Interest or share of profit on saving deposits and fixed deposits etc",
    "bn": "সঞ্চয়ী আমানত এবং স্থায়ী আমানত, ইত্যাদির সুদ"
  },
  {
    "id": 76,
    "codeEn": "53FF",
    "en": "Real estate or land development business",
    "bn": "রিয়েল এস্টেট বা ভূমি উন্নয়ন ব্যবসায়"
  },
  {
    "id": 77,
    "codeEn": "53G",
    "en": "Deduction at source from Insurance Commission",
    "bn": "বীমা কমিশন"
  },
  {
    "id": 78,
    "codeEn": "53GG",
    "en": "Deduction at source from Fees of survey or so for general insurance company",
    "bn": "জেনারেল ইন্স্যুরেন্স কোম্পানির সার্ভেয়ারের ফিস"
  },
  {
    "id": 79,
    "codeEn": "53H",
    "en": "Transfer of property",
    "bn": "সম্পত্তি হস্তান্তর"
  },
  {
    "id": 80,
    "codeEn": "53HH",
    "en": "Collection of Tax from lease of property",
    "bn": "সম্পত্তির লীজ প্রদান"
  },
  {
    "id": 81,
    "codeEn": "53I",
    "en": "Deduction at source from Interest on deposit of post office",
    "bn": "ডাকঘর সঞ্চয় ব্যাংক হিসাবে জমার উপর সুদ"
  },
  {
    "id": 82,
    "codeEn": "53J",
    "en": "Deduction at source from rental value of vacant land or plant or machinery.",
    "bn": "খালি জমি, প্লান্ট বা মেশিনারী ভাড়া"
  },
  {
    "id": 83,
    "codeEn": "53K",
    "en": "Deduction of tax from advertising bill of Newspaper or Magazine or Private Television channel or Private Radio station, etc.",
    "bn": "নিবাসী প্রতিষ্ঠানকে বিজ্ঞাপন বা এয়ার টাইম ক্রয়ের বিল পরিশোধ"
  },
  {
    "id": 84,
    "codeEn": "53M",
    "en": "Transfer of shares by the sponsor shareholders of accompany listed with stock exchange",
    "bn": "স্পন্সর শেয়ারহোল্ডার বা ডিরেক্টর কর্তৃক স্টক এক্সচেঞ্জে তালিকাভুক্ত কোম্পানির শেয়ার হস্তান্তর"
  },
  {
    "id": 85,
    "codeEn": "53N",
    "en": "Transfer of shares of any Stock Exchange",
    "bn": "কোন স্টক এক্সচেঞ্জের শেয়ার হস্তান্তর"
  },
  {
    "id": 86,
    "codeEn": "53P",
    "en": "Deduction of tax from any sum paid by real estate developer to land owner.",
    "bn": "রিয়েল এস্টেট ডেভলপার কর্তৃক জমির মালিককে অর্থ পরিশোধ"
  },
  {
    "id": 87,
    "codeEn": "54(a)",
    "en": "Shareholder is a company",
    "bn": "লভাংশ/ ডিভিডেন্ড হতে কর্তন শেয়ারহোল্ডার কোম্পানি হলে"
  },
  {
    "id": 88,
    "codeEn": "54(b)",
    "en": "Shareholder is a person other than company",
    "bn": "লভাংশ/ ডিভিডেন্ড হতে কর্তন শেয়ারহোল্ডার কোম্পানি ব্যতীত হলে"
  },
  {
    "id": 89,
    "codeEn": "55",
    "en": "Deduction from Income from lottery,etc",
    "bn": "লটারি আয়"
  },
  {
    "id": 90,
    "codeEn": "56(1)(1)",
    "en": "Advisory or consultancy service",
    "bn": "উপদেষ্টা অথবা কনসালটেন্সি সার্ভিস"
  },
  {
    "id": 91,
    "codeEn": "56(1)(2)",
    "en": "Pre-shipment inspection service",
    "bn": "প্রি-শিপমেন্ট ইন্সপেকশন সার্ভিস"
  },
  {
    "id": 92,
    "codeEn": "56(1)(3)",
    "en": "Professional service, technical services, technical know-how or technical assistance",
    "bn": "প্রফেশনাল সার্ভিস, টেকনিক্যাল সার্ভিসেস, টেকনিক্যাল নো-হাউ বা টেকনিক্যাল এ্যাসিসটেন্স"
  },
  {
    "id": 93,
    "codeEn": "56(1)(4)",
    "en": "Architecture, interior design or landscape design, fashion design or process design",
    "bn": "আর্কিটেকচার, ইন্টেরিয়র ডিজাইন বা ল্যান্ডস্কেপ ডিজাইন, ফ্যাশন ডিজাইন বা প্রসেস ডিজাইন"
  },
  {
    "id": 94,
    "codeEn": "56(1)(5)",
    "en": "Certification, rating etc.",
    "bn": "সার্টিফিকেশন, রেটিং ইত্যাদি"
  },
  {
    "id": 95,
    "codeEn": "56(1)(6)",
    "en": "Charge or rent for satellite, airtime or frequency, rent for channel broadcast",
    "bn": "স্যাটেলাইট ভাড়া বা চার্জ, এয়ারটাইম বা ফ্রিকোয়েন্সি, চ্যানেল ব্রডকাস্ট ভাড়া"
  },
  {
    "id": 96,
    "codeEn": "56(1)(7)",
    "en": "Legal service",
    "bn": "লিগ্যাল সার্ভিস"
  },
  {
    "id": 97,
    "codeEn": "56(1)(8)",
    "en": "Management service including event management",
    "bn": "ইভেন্ট ম্যানেজমেন্টসহ ম্যানেজমেন্ট সার্ভিস"
  },
  {
    "id": 98,
    "codeEn": "56(1)(9)",
    "en": "Commission",
    "bn": "কমিশন"
  },
  {
    "id": 99,
    "codeEn": "56(1)(10)",
    "en": "Royalty, license fee or payments related to intangibles",
    "bn": "রয়্যালটি, লাইসেন্স ফি বা ইনট্যানজিবল সংশ্লিষ্ট পরিশোধ"
  },
  {
    "id": 100,
    "codeEn": "56(1)(11)",
    "en": "Interest",
    "bn": "সুদ/মুনাফা"
  },
  {
    "id": 101,
    "codeEn": "56(1)(12)",
    "en": "Advertisement broadcasting",
    "bn": "বিজ্ঞাপন প্রচার"
  },
  {
    "id": 102,
    "codeEn": "56(1)(13)",
    "en": "Advertisement making or Digital marketing",
    "bn": "বিজ্ঞাপন তৈরি অথবা ডিজিটাল মাকেটিং"
  },
  {
    "id": 103,
    "codeEn": "56(1)(14)",
    "en": "Air transport or water transport except for 102 and 103A",
    "bn": "এয়ার বা ওয়াটার ট্রান্সপোর্ট (ধারা 102 বা 103A তে বর্ণিত পরিবহন সেবার ক্ষেত্র ব্যতীত)"
  },
  {
    "id": 104,
    "codeEn": "56(1)(15)",
    "en": "Contractor or sub-contractor of manufacturing, process or conversion",
    "bn": "উৎপাদন প্রক্রিয়াকরণ বা রূপান্তর ইত্যাদি কাজে নিয়োজিত ঠিকাদার বা উপ-ঠিকাদার"
  },
  {
    "id": 105,
    "codeEn": "56(1)(16)",
    "en": "Supplier",
    "bn": "সরবরাহকারী"
  },
  {
    "id": 106,
    "codeEn": "56(1)(17)",
    "en": "Capital Gain",
    "bn": "মূলধনী মুনাফা"
  },
  {
    "id": 107,
    "codeEn": "56(1)(18)",
    "en": "Insurance premium",
    "bn": "ইন্স্যুওরেন্স প্রিমিয়াম"
  },
  {
    "id": 108,
    "codeEn": "56(1)(19)",
    "en": "Rental of machinery, equipment etc.",
    "bn": "যন্ত্রপাতি, যন্ত্রাংশ ইত্যাদি ভাড়া"
  },
  {
    "id": 109,
    "codeEn": "56(1)(20)",
    "en": "Dividend",
    "bn": "লভ্যাংশ"
  },
  {
    "id": 110,
    "codeEn": "56(1)(21)",
    "en": "Artist, singer or player",
    "bn": "শিল্পী, গায়ক/গায়িকা, খেলোয়াড়গণ"
  },
  {
    "id": 111,
    "codeEn": "56(1)(22)",
    "en": "Salary or remuneration",
    "bn": "বেতন বা রেমুনারেশন"
  },
  {
    "id": 112,
    "codeEn": "56(1)(23)",
    "en": "Exploration or drilling in petroleum operations",
    "bn": "তৈল, গ্যাস অনুসন্ধান অথবা উত্তোলন সংক্রান্ত কূপ খনন কাজ"
  },
  {
    "id": 113,
    "codeEn": "56(1)(24)",
    "en": "Survey for coal, oil or gas exploration",
    "bn": "তৈল, গ্যাস অনুসন্ধানে সকল প্রকারের জরীপ কাজ"
  },
  {
    "id": 114,
    "codeEn": "56(1)(24)(A)",
    "en": "Fees, etc. of surveyors of general insurance company",
    "bn": "সাধারণ বীমা কোম্পানির সার্ভেয়ারদের ফি"
  },
  {
    "id": 115,
    "codeEn": "56(1)(25)",
    "en": "Any service for making connectivity between oil or gas field and its export point",
    "bn": "তৈল-গ্যাস ক্ষেত্র (Field) থেকে তৈল বা গ্যাস রপ্তানী পয়েন্ট (Export Point) পর্যন্ত প্রদত্ত অন্য যে কোনো সেবা"
  },
  {
    "id": 116,
    "codeEn": "56(1)(26)",
    "en": "Any payments against any services not mentioned above",
    "bn": "ধারায় বর্ণিত খাতসমূহ ব্যতীত অন্য যে কোনো সেবা"
  },
  {
    "id": 117,
    "codeEn": "56(1)(27)",
    "en": "Any other payments",
    "bn": "ধারার অধীনে অন্য যে কোনো ধরনের পরিশোধ"
  },
  {
    "id": 118,
    "codeEn": "57",
    "en": "Penalty for no deduction",
    "bn": "উৎস কর কর্তনে ব্যর্থতায় জরিমানা"
  },
  {
    "id": 119,
    "codeEn": "57A",
    "en": "Consequences of the issuance of fake certificate of tax deduction",
    "bn": "উৎস কর কর্তনের ভুয়া সনদ প্রদানে জরিমানা"
  },
  {
    "id": 120,
    "codeEn": "63",
    "en": "Payment of tax where no deduction is made",
    "bn": "উৎসে কর কর্তন না করার কারণে করদাতা কর্তৃক প্রদত্ত কর"
  },
  {
    "id": 121,
    "codeEn": "64",
    "en": "Advance Tax",
    "bn": "অগ্রিম আয়কর"
  },
  {
    "id": 122,
    "codeEn": "68A",
    "en": "Advance tax on cigarrete manufacturer",
    "bn": "সিগারেট প্রস্তুতকারকের অগ্রিম কর"
  },
  {
    "id": 123,
    "codeEn": "68B",
    "en": "Advance tax for the owners of private motor car",
    "bn": "মোটর গাড়ির মালিকানাজনিত অনুমিত আয়ের উপর অগ্রিম কর"
  },
  {
    "id": 124,
    "codeEn": "73A",
    "en": "Delay interest",
    "bn": "বিলম্ব সুদ"
  },
  {
    "id": 125,
    "codeEn": "74",
    "en": "Tax with return",
    "bn": "রিটার্নের সাথে পরিশোধিত কর"
  },
  {
    "id": 126,
    "codeEn": "102",
    "en": "Shipping business of non-residents",
    "bn": "অনিবাসী শিপিং ব্যবসার ভাড়া ইত্যাদির উপর কর"
  },
  {
    "id": 127,
    "codeEn": "103A",
    "en": "Airlines business of non residents",
    "bn": "অনিবাসী এয়ারলাইন্স ব্যবসার ভাড়া ইত্যাদির উপর কর"
  },
  {
    "id": 128,
    "codeEn": "107G",
    "en": "Penalty in failure of Statement of International Transaction",
    "bn": "আন্তর্জাতিক লেনদেনের হিসাব উপস্থাপনে ব্যর্থতায় জরিমানা"
  },
  {
    "id": 129,
    "codeEn": "107H",
    "en": "Penalty for non complaince of notice of TPO",
    "bn": "ট্রান্সফার প্রাইসিং অফিসারের নোটিশ পরিপালনে ব্যর্থতায় জরিমানা"
  },
  {
    "id": 130,
    "codeEn": "107HH",
    "en": "Penalty for non submission of TP return",
    "bn": "ট্রান্সফার প্রাইসিং রিটার্ন জমা না দেওয়ায় জরিমানা"
  },
  {
    "id": 131,
    "codeEn": "123(1)",
    "en": "Penalty for not maintaining account",
    "bn": "নির্ধারিত পদ্ধতিতে হিসাব না রাখার জরিমানা"
  },
  {
    "id": 132,
    "codeEn": "123(2)",
    "en": "Penalty for not depositing house rent through bank",
    "bn": "বাড়ি ভাড়া ব্যাংক হিসাবে জমা না করার জরিমানা"
  },
  {
    "id": 133,
    "codeEn": "124(1)",
    "en": "Penalty for non submission of return",
    "bn": "যথাসময়ে রিটার্ন দাখিল না করার জরিমানা"
  },
  {
    "id": 134,
    "codeEn": "124(2)",
    "en": "Penalty for non filing or furnishing of Withholding tax return, certificate and other statement",
    "bn": "উৎসে করের রিটার্ন ও কতিপয় বিবরণী জমা না দেয়ার জরিমানা"
  },
  {
    "id": 135,
    "codeEn": "124(3)",
    "en": "Penalty for not showing TIN certificate u/s 184C",
    "bn": "টিআইএন সনদ প্রদর্শন না করার জরিমানা"
  },
  {
    "id": 136,
    "codeEn": "124(4)",
    "en": "Penalty for non furnishing information u/s 113",
    "bn": "তথ্যাদি সরবরাহ করতে ব্যর্থ হওয়ায় জরিমানা"
  },
  {
    "id": 137,
    "codeEn": "124A",
    "en": "Penalty for using fake TIN",
    "bn": "জাল টিআইএন ব্যবহারের জরিমানা"
  },
  {
    "id": 138,
    "codeEn": "124AA",
    "en": "Penalty for failure to verify Taxpayer’s Identification Number, etc",
    "bn": "টিআইএন যাচাই না করার জরিমানা"
  },
  {
    "id": 139,
    "codeEn": "125",
    "en": "Penalty for failure to pay advance tax",
    "bn": "অগ্রিম কর না দেয়ার জরিমানা"
  },
  {
    "id": 140,
    "codeEn": "126",
    "en": "Penalty for non compliance of notice",
    "bn": "নোটিশ অমান্য করার জরিমানা"
  },
  {
    "id": 141,
    "codeEn": "127",
    "en": "Penalty for not paying tax u/s 74",
    "bn": "ধারায় কর পরিশোধ না করার জরিমানা"
  },
  {
    "id": 142,
    "codeEn": "128",
    "en": "Penalty for concealment of income",
    "bn": "আয় গোপন করার জরিমানা"
  },
  {
    "id": 143,
    "codeEn": "129A",
    "en": "Penalty for incorrect or false audit report by chartered accountant.",
    "bn": "চাটার্ড একউন্টেন্ট কর্তৃক অসত্য বা মিথ্যা অডিট রিপোর্ট দেয়ার জরিমানা"
  },
  {
    "id": 144,
    "codeEn": "129B",
    "en": "Penalty for furnishing fake audit report",
    "bn": "মিথ্যা অডিট রিপোর্ট দেয়ার জরিমানা"
  },
  {
    "id": 145,
    "codeEn": "135",
    "en": "Tax on notice of demand",
    "bn": "নোটিশের ভিত্তিতে কর দাবি পরিশোধ"
  },
  {
    "id": 146,
    "codeEn": "137",
    "en": "Penalty for default in payment of tax",
    "bn": "যথাসময়ে কর পরিশোধ না করার জরিমানা"
  },
  {
    "id": 147,
    "codeEn": "158",
    "en": "Tax for case heraing in Applleate Tribunal",
    "bn": "আপীলাত ট্রাইবুন্যালে মামলা শুনানির জন্যে প্রদেয় কর"
  },
  {
    "id": 148,
    "codeEn": "SRO214",
    "en": "Presumptive tax on inland water carriers",
    "bn": "অভ্যন্তরীণ নৌযান, কার্গো, কোস্টার বা ডাম্পবার্জ এর অনুমিত আয়কর"
  },
  {
    "id": 149,
    "codeEn": "SRO215",
    "en": "Presumptive tax on Bus Truck, Minibus etc",
    "bn": "বাস, ট্রাক, মিনিবাস, কোস্টার ইত্যাদির অনুমিত আয়কর"
  },
  {
    "id": 150,
    "codeEn": "56(1)(28)",
    "en": "Any other payments",
    "bn": "ধারার অধীনে অন্য যে কোনো ধরনের পরিশোধ"
  },
  {
    "id": 151,
    "codeEn": "184C",
    "en": "Displaying proof of submission of return",
    "bn": "রিটার্ন জমা দেওয়ার প্রমাণ প্রদর্শন না করার জরিমানা"
  },
  {
    "id": 152,
    "codeEn": "19F",
    "en": "Special Tax Treatment in respect of undisclosed offshore assets",
    "bn": "অফসোর সম্পত্তির ট্যাক্স ট্রিটমেন্ট"
  },
  {
    "id": 153,
    "codeEn": "19G",
    "en": "Penalty for any offshore asset not disclosed in the return",
    "bn": "অপ্রদর্শিত অফসোর সম্পত্তির জরিমানা"
  },
  {
    "id": 154,
    "codeEn": "52A(1)",
    "en": "Deduction from payment for Royalties, Know How and other intangibles",
    "bn": "রয়্যালটিজ, ফ্র্যাঞ্চাইজ, লাইসেন্স ফি, know-how, কপিরাইট, ট্রেডমার্ক,  সার্ভে ইত্যাদি সহ অন্যান্য সকল intangibles ব্যবহারে অর্থ প্রদানের উপর উৎস কর"
  },
  {
    "id": 155,
    "codeEn": "52AA(1)(2)(i)",
    "en": "Professional service",
    "bn": "প্রফেশনাল সার্ভিস"
  },
  {
    "id": 156,
    "codeEn": "52AA(1)(2)(ii)",
    "en": "Technical services fee",
    "bn": "টেকনিক্যাল সার্ভিসেস"
  },
  {
    "id": 157,
    "codeEn": "52AA(1)(2)(iii)",
    "en": "Technical assistance fee",
    "bn": "টেকনিক্যাল নো-হাউ বা টেকনিক্যাল এ্যাসিসটেন্স"
  },
  {
    "id": 158,
    "codeEn": "52AA(1)(13)(i)",
    "en": "Transport service, carrying service, vehicle rental service or repair & maintenance service",
    "bn": "যানবাহন সেবা, পরিবহন সেবা, গাড়ি ভাড়া সেবা, মেরামত সেবা"
  },
  {
    "id": 159,
    "codeEn": "52AA(1)(13)(ii)",
    "en": "Any other service under any sharing economy platform including ride sharing service, coworking space providing service and accomodation providing service",
    "bn": "অন্যান্য সেবা যেমন, রাইড শেয়ারিং, কো-ওয়ার্কিং স্পেস শেয়ারিং, বাসস্থান শেয়ারিং ইত্যাদি"
  },
  {
    "id": 160,
    "codeEn": "52AA(1)(15)",
    "en": "Internet Service",
    "bn": "ইন্টারনেট সেবা"
  },
  {
    "id": 161,
    "codeEn": "52AA(1)(16)",
    "en": "Service Delivery agents engaged in mobile financial services or channel partners of mobile financial services",
    "bn": "মোবাইল ফিনানশিয়াল সার্ভিস অথবা মোবাইল ফিনানশিয়াল সার্ভিসের চ্যানেল পার্টনার"
  },
  {
    "id": 162,
    "codeEn": "52AA(1)(17)",
    "en": "Any other service which is not mentioned in Chapter VII of this Ordinance and is not a service provided by any bank, insurance, mobile financial services or financial institutions",
    "bn": "অন্য যে কোনো সেবা যা এই অধ্যাদেশের অধ্যায় vii এ উল্লেখ নেই এবং কোনো ব্যাংক, বীমা, আর্থিক প্রতিষ্ঠান, বা মোবাইল ফিনানশিয়াল সার্ভিস কর্তৃক কোনো সেবা প্রদান করা হয়নি"
  },
  {
    "id": 163,
    "codeEn": "53BB(1)",
    "en": "Deduction of tax from export proceeds of goods",
    "bn": "রপ্তানি হতে উৎসে কর্তন"
  },
  {
    "id": 164,
    "codeEn": "53F(1)(1)",
    "en": "Interest or share of profit on saving deposits and fixed deposits etc-for company",
    "bn": "সঞ্চয়ী আমানত এবং স্থায়ী আমানত, ইত্যাদির সুদ-কোম্পানির ক্ষেত্রে"
  },
  {
    "id": 165,
    "codeEn": "53F(1)(2)",
    "en": "Interest or share of profit on saving deposits and fixed deposits etc-for other than company",
    "bn": "সঞ্চয়ী আমানত এবং স্থায়ী আমানত, ইত্যাদির সুদ-কোম্পানি ব্যতীত"
  },
  {
    "id": 166,
    "codeEn": "53F(1)(3)",
    "en": "Interest or share of profit on saving deposits and fixed deposits etc-for public university or educational institution",
    "bn": "সঞ্চয়ী আমানত এবং স্থায়ী আমানত, ইত্যাদির সুদ-শিক্ষা প্রতিষ্ঠানের ক্ষেত্রে"
  },
  {
    "id": 167,
    "codeEn": "53F(1)(4)",
    "en": "Interest or share of profit on saving deposits and fixed deposits etc-for recognized provident fund, approved gratuity fund, approved superannuation fund or pension fund",
    "bn": "সঞ্চয়ী আমানত এবং স্থায়ী আমানত, ইত্যাদির সুদ-অনুমোদিত প্রোভিডেন্ড ফান্ড, অনুমোদিত গ্রাচুইটি ফান্ড, অনুমোদিত সুপার অ্যানুয়েশন ফান্ড বা পেনশন ফান্ড"
  },
  {
    "id": 168,
    "codeEn": "53J(1)",
    "en": "Deduction at source from rental value of vacant land or plant or machinery.",
    "bn": "খালি জমি, প্লান্ট বা মেশিনারী ভাড়া"
  },
  {
    "id": 169,
    "codeEn": "53Q(1)",
    "en": "Collection of tax from motor vehicles plying commercially",
    "bn": "বাণিজ্যিকভাবে চলমান মোটরযান থেকে কর আদায়"
  },
  {
    "id": 170,
    "codeEn": "53R(1)",
    "en": "Collection of tax from inland ships",
    "bn": "অভ্যন্তরীণ জাহাজ থেকে কর আদায়"
  }
];
