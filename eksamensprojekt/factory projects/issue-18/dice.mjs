// Dice rolling utility functions

class Dice {
    static roll() {
        return Math.floor(Math.random() * 6) + 1;
    }

    static rollMultiple(n) {
        const dice = [];
        for (let i = 0; i < n; i++) {
            dice.push(this.roll());
        }
        return dice;
    }

    static calculateSum(diceValues) {
        return diceValues.reduce((sum, val) => sum + val, 0);
    }
}

export default Dice;