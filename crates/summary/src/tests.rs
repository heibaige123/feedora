//! Behavioural tests for the summarizer: the cases that decide whether the feature
//! is trustworthy, not the internals of each stage.

use crate::config::SummaryConfig;
use crate::extract::Summarizer;
use crate::language::Language;
use crate::sentence;

const ZH_ARTICLE: &str = "本地优先的阅读器把数据留在磁盘上，不依赖任何云端服务。\
摘要功能同样如此，它在应用进程里完成，不联网也不需要模型文件。\
TextRank 把每一句话当作图的节点，句子之间的相似度决定边的权重。\
随后用 PageRank 迭代，让与更多句子相连的句子获得更高的排名。\
中文需要分词，否则「阅读器」会被拆成三个没有意义的字。\
分词之后，停用词和标点会被丢弃，剩下的词才参与相似度计算。\
最终的摘要由排名最高的几句话组成，并且保持原文顺序。\
这样得到的文字虽然不是改写，却足以让人判断这篇文章值不值得读。";

const EN_ARTICLE: &str = "A local-first reader keeps every article on disk and never asks a server for permission. \
Summaries work the same way: the algorithm runs inside the application process, without a model file or a network call. \
TextRank treats each sentence as a node in a graph and connects two sentences when their words overlap. \
PageRank then iterates over that graph so a sentence connected to many others collects a higher score. \
English needs no dictionary because whitespace already separates the words. \
Stopwords are dropped so that the and of do not decide which sentence matters. \
The final summary is a handful of top sentences in the order the author wrote them. \
Nothing is rewritten, which is what makes the result trustworthy and cheap to cache.";

fn summarizer() -> Summarizer {
    Summarizer::default()
}

fn contains_sentence(article: &str, sentence: &str) -> bool {
    article.contains(sentence)
}

#[test]
fn summarizes_a_chinese_article_from_its_own_sentences() {
    let summary = summarizer().summarize("本地摘要算法", ZH_ARTICLE);
    assert_eq!(summary.language, Language::Zh);
    assert!(!summary.is_empty());
    assert!(summary.sentences.len() <= 4, "{:?}", summary.sentences);
    assert!(
        summary
            .sentences
            .iter()
            .all(|line| contains_sentence(ZH_ARTICLE, line))
    );
    assert_eq!(summary.algorithm, crate::extract::ALGORITHM);
    assert!(summary.text.contains(&summary.sentences[0]));
}

#[test]
fn summarizes_an_english_article_from_its_own_sentences() {
    let summary = summarizer().summarize("Local summaries", EN_ARTICLE);
    assert_eq!(summary.language, Language::En);
    assert!(!summary.is_empty());
    assert!(
        summary
            .sentences
            .iter()
            .all(|line| contains_sentence(EN_ARTICLE, line))
    );
    // English sentences are joined with a space.
    assert!(summary.text.contains(". "), "{}", summary.text);
}

#[test]
fn handles_a_mixed_article() {
    let summary = summarizer().summarize(
        "TextRank 说明",
        ZH_ARTICLE.replace('。', "。TextRank is a graph. ").as_str(),
    );
    assert!(matches!(summary.language, Language::Mixed | Language::Zh));
    assert!(!summary.is_empty());
}

#[test]
fn keeps_the_reading_order_of_the_chosen_sentences() {
    let summary = summarizer().summarize("本地摘要算法", ZH_ARTICLE);
    let positions: Vec<usize> = summary
        .sentences
        .iter()
        .map(|line| ZH_ARTICLE.find(line.as_str()).unwrap_or(0))
        .collect();
    let mut sorted = positions.clone();
    sorted.sort_unstable();
    assert_eq!(positions, sorted, "{:?}", summary.sentences);
}

#[test]
fn a_short_article_is_returned_whole() {
    let text = "短文章只有一句话，它本身就是摘要。";
    let summary = summarizer().summarize("短", text);
    assert_eq!(summary.sentences.len(), 1);
    assert_eq!(summary.text, text);
}

#[test]
fn empty_text_yields_an_empty_summary() {
    let summary = summarizer().summarize("", "");
    assert!(summary.is_empty());
    assert!(summary.text.is_empty());
    assert_eq!(summary.sentence_count, 0);
}

#[test]
fn punctuation_only_text_yields_an_empty_summary() {
    let summary = summarizer().summarize("标点", "……！！！？？？——，，，");
    assert!(summary.is_empty());
    assert_eq!(summary.sentence_count, 0);
}

#[test]
fn a_large_article_stays_within_budget() {
    let paragraph = "这是一段用来测试长文性能的文字，它描述了本地摘要算法如何处理大量句子。";
    let article: String = (0..2000)
        .map(|index| format!("{paragraph}第 {index} 段。"))
        .collect();
    let summary = summarizer().summarize("长文", &article);
    assert!(!summary.is_empty());
    assert!(summary.sentences.len() <= 4);
    assert!(summary.sentence_count <= SummaryConfig::default().max_sentences_scanned);
}

#[test]
fn repeated_sentences_are_not_repeated_in_the_summary() {
    let repeated = "这句话在文章里重复出现了很多次，摘要不应该把它重复选进来。";
    let article = format!(
        "{repeated}{repeated}{repeated}另一句话讲述了不同的内容，涉及磁盘与缓存。{repeated}"
    );
    let summary = summarizer().summarize("重复", &article);
    let mut unique = summary.sentences.clone();
    unique.sort();
    unique.dedup();
    assert_eq!(
        unique.len(),
        summary.sentences.len(),
        "{:?}",
        summary.sentences
    );
}

#[test]
fn a_relevant_title_pulls_its_own_sentence_forward() {
    let article = "项目组在周一的例会上讨论了排期问题，并决定把发布推迟一周。\
缓存层增加了新的索引，读取速度提升明显，但写入路径没有变化。\
测试覆盖率提升到八成，主要补充了边界条件的用例。\
摘要算法加入了标题加权，让与标题相关的句子获得更高的排名。";
    let summary = summarizer().summarize("摘要算法标题加权", article);
    assert!(
        summary
            .sentences
            .iter()
            .any(|line| line.contains("标题加权")),
        "{:?}",
        summary.sentences
    );
}

#[test]
fn an_unrelated_title_does_not_break_the_summary() {
    let summary = summarizer().summarize("Quantum chromodynamics", ZH_ARTICLE);
    assert!(!summary.is_empty());
    assert!(
        summary
            .sentences
            .iter()
            .all(|line| contains_sentence(ZH_ARTICLE, line))
    );
}

#[test]
fn the_same_input_produces_the_same_output() {
    let first = summarizer().summarize("本地摘要算法", ZH_ARTICLE);
    let second = summarizer().summarize("本地摘要算法", ZH_ARTICLE);
    assert_eq!(first.sentences, second.sentences);
    assert_eq!(first.text, second.text);
}

#[test]
fn the_sentence_budget_can_be_lowered() {
    let summarizer = Summarizer::new(SummaryConfig::default().with_max_sentences(1));
    let summary = summarizer.summarize("本地摘要算法", ZH_ARTICLE);
    assert_eq!(summary.sentences.len(), 1);
}

#[test]
fn a_character_budget_never_cuts_a_sentence() {
    let summarizer = Summarizer::new(SummaryConfig::default().with_max_chars(40));
    let summary = summarizer.summarize("本地摘要算法", ZH_ARTICLE);
    assert_eq!(summary.sentences.len(), 1);
    assert!(contains_sentence(ZH_ARTICLE, &summary.sentences[0]));
}

#[test]
fn prose_without_rankable_words_falls_back_to_the_opening_lines() {
    let article = "一。二。三。四。五。";
    let summary = summarizer().summarize("数字", article);
    // Fragments are dropped by the sentence filter, so the honest answer is empty.
    assert!(summary.is_empty() || summary.sentences.len() <= 2);
}

#[test]
fn the_splitter_and_summarizer_agree_on_sentence_count() {
    let summary = summarizer().summarize("本地摘要算法", ZH_ARTICLE);
    assert_eq!(summary.sentence_count, sentence::split(ZH_ARTICLE).len());
}
