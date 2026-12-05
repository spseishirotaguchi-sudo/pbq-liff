(function(){
  var state = new URLSearchParams(location.search).get('liff.state') || '';
  if (/^\/operations(?:\/(?:member|v2|events))?\/?(?:[?#]|$)/.test(state)) {
    document.documentElement.classList.add('liff-tool-entry');
  }
})();
