export default function Help() {
  return (
    <div className="help">
      <h2>How to play</h2>
      <p>
        A cryptic clue reads like a sentence, but it&rsquo;s really two routes
        to the same answer:
      </p>
      <ul>
        <li>
          a <strong>definition</strong>, always at the start or the end
        </li>
        <li>
          <strong>wordplay</strong>, such as a hidden word, an anagram, or parts
          that join up
        </li>
      </ul>
      <p>
        A few clues are double definitions instead: two meanings of the same
        word, side by side. Rarer still, there are three meanings, or the whole
        clue is both the definition and the wordplay.
      </p>
      <p>
        The number in brackets is the length of the answer. Ignore what the
        sentence seems to say, and look for where it splits in two.
      </p>
      <p>Stuck? You have three hints:</p>
      <ul>
        <li>
          <strong>Definition</strong> marks the words that define the answer.
        </li>
        <li>
          <strong>Indicators</strong> marks the words that tell you what to do,
          such as &ldquo;mixed&rdquo; for an anagram. In a double definition, it
          marks the second one.
        </li>
        <li>
          <strong>One letter</strong> reveals a letter that you pick.
        </li>
      </ul>
    </div>
  );
}
