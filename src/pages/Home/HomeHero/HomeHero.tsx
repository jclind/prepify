import React, { FC } from 'react'
import './HomeHero.scss'
import heroPhone from 'src/assets/home-hero/hero-phone.webp'
import hero1600 from 'src/assets/home-hero/hero-1600.webp'
import hero3178 from 'src/assets/home-hero/hero-3178.webp'
import SearchRecipesInput from 'src/Components/SearchRecipesInput/SearchRecipesInput'
import HomeCookSuggestion from '../HomeCookSuggestion'

const HomeHero: FC = () => {
  return (
    <div className='home-hero'>
      {/* The loading shell in index.html paints the same files at the same widths,
          so this one is already loaded. Change the two together. The phone file is
          the middle 1000 px of the wide one, all a phone shows of it. */}
      <picture>
        <source media='(max-width: 500px)' srcSet={heroPhone} width={1000} height={1000} />
        <source media='(min-width: 1601px)' srcSet={hero3178} />
        <img
          src={hero1600}
          srcSet={`${hero1600}, ${hero3178} 2x`}
          alt='Assorted Foods Background'
          className='background'
          height={1000}
          width={3178}
          title='Assorted Foods Background'
          loading='eager'
          fetchPriority='high'
        />
      </picture>
      <div className='hero-overlay'>
        <h1 className='text'>Save money. Reduce stress. Be healthy.</h1>
        <SearchRecipesInput autoComplete={true} />
        <HomeCookSuggestion />
      </div>
    </div>
  )
}

export default HomeHero
