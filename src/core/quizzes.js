// Built-in quiz packs. `correct` is the index of the right answer.
const q = (text, answers, correct) => ({ text, answers, correct });

export const quizPacks = Object.freeze({
    general: {
        id: 'general',
        title: 'General Knowledge',
        description: 'A bit of everything. A good warm-up.',
        questions: [
            q('Which planet is known as the Red Planet?', ['Venus', 'Jupiter', 'Mars', 'Saturn'], 2),
            q('What is the fastest land animal?', ['Cheetah', 'Lion', 'Horse', 'Leopard'], 0),
            q('Which is the longest river in Africa?', ['Congo', 'Nile', 'Niger', 'Zambezi'], 1),
            q('What is the chemical symbol for gold?', ['Ag', 'Fe', 'Au', 'Gd'], 2),
            q('In what year was the first iPhone released?', ['2005', '2007', '2009', '2010'], 1),
            q('How many keys does a standard piano have?', ['76', '81', '92', '88'], 3),
            q('What is the capital of Australia?', ['Canberra', 'Sydney', 'Melbourne', 'Perth'], 0),
            q('Which ocean is the largest?', ['Atlantic', 'Indian', 'Arctic', 'Pacific'], 3)
        ]
    },
    science: {
        id: 'science',
        title: 'Science, Space & Tech',
        description: 'From cells to the cosmos.',
        questions: [
            q('What is the powerhouse of the cell?', ['Nucleus', 'Ribosome', 'Mitochondria', 'Golgi body'], 2),
            q('Who is widely considered the first computer programmer?', ['Ada Lovelace', 'Alan Turing', 'Charles Babbage', 'Grace Hopper'], 0),
            q('Roughly how long does sunlight take to reach Earth?', ['8 seconds', '8 minutes', '80 minutes', 'It is instant'], 1),
            q("What is the most abundant gas in Earth's atmosphere?", ['Oxygen', 'Carbon dioxide', 'Nitrogen', 'Argon'], 2),
            q("What does 'HTTP' stand for?", ['HyperText Transfer Protocol', 'High-Tech Transport Process', 'Home Text Tracking Port', 'Hyper Tool Transmission Path'], 0),
            q('How many bones does a typical adult human have?', ['186', '226', '246', '206'], 3),
            q('Which planet has the shortest day?', ['Earth', 'Jupiter', 'Mercury', 'Neptune'], 1),
            q('What is the hardest natural material?', ['Quartz', 'Steel', 'Topaz', 'Diamond'], 3)
        ]
    },
    popculture: {
        id: 'popculture',
        title: 'Movies, Music & Games',
        description: 'Blockbusters, chart-toppers and high scores.',
        questions: [
            q('Which film was the first to pass $2 billion at the worldwide box office?', ['Avatar', 'Titanic', 'Avengers: Endgame', 'Jurassic Park'], 0),
            q("Which artist released the album 'Thriller'?", ['Prince', 'Stevie Wonder', 'Michael Jackson', 'David Bowie'], 2),
            q('In Harry Potter, which house values courage and chivalry?', ['Ravenclaw', 'Hufflepuff', 'Slytherin', 'Gryffindor'], 3),
            q("What is the name of Peter Parker's uncle?", ['Uncle Bob', 'Uncle Ben', 'Uncle Dave', 'Uncle Steve'], 1),
            q('Which of these is the best-selling video game?', ['Tetris for Game Boy', 'Minecraft', 'Wii Sports', 'Skyrim'], 1),
            q('How many strings does a standard violin have?', ['Six', 'Five', 'Four', 'Eight'], 2),
            q('Which band recorded the album Abbey Road?', ['The Beatles', 'The Rolling Stones', 'Queen', 'Pink Floyd'], 0),
            q('What kind of fish is Nemo?', ['Goldfish', 'Blue tang', 'Pufferfish', 'Clownfish'], 3)
        ]
    },
    riddles: {
        id: 'riddles',
        title: 'Brain Teasers & Riddles',
        description: 'Tricky ones. Read twice.',
        questions: [
            q("What has keys but can't open any locks?", ['A map', 'A piano', 'A treasure chest', 'A clock'], 1),
            q('The more of this there is, the less you see. What is it?', ['Glass', 'Darkness', 'Water', 'Silence'], 1),
            q('What can travel around the world while staying in a corner?', ['A stamp', 'A compass', 'A satellite', 'A coin'], 0),
            q('What has a head and a tail, but no body?', ['A snake', 'A coin', 'A lizard', 'A kite'], 1),
            q('What has hands, but cannot clap?', ['A puppet', 'A clock', 'A statue', 'A shadow'], 1),
            q('What gets wetter the more it dries?', ['A sponge', 'A river', 'The rain', 'A towel'], 3),
            q('What goes up but never comes down?', ['A balloon', 'A rocket', 'Your age', 'A kite'], 2),
            q('What has many teeth but cannot bite?', ['A comb', 'A shark', 'A zip bag', 'A puppy'], 0)
        ]
    }
});
