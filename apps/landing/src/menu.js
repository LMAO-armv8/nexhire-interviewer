// The menu on phones opens without a script. This closes it after a choice.
const menu = document.querySelector('.menu')
menu.addEventListener('click', (event) => { if (event.target.closest('a')) menu.hidePopover() })
